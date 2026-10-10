"""Assert the deployed AWS resources match what infra/live/ declares.

Read-only. Run after `terraform apply`, or via the manually-triggered `infra`
CI job. See conftest.py for credentials handling and resource discovery.
"""

from __future__ import annotations

import pytest
from botocore.exceptions import ClientError

from conftest import (
    BUDGET_NAME,
    EXPECTED_ACCOUNT_ID,
    SITE_BUCKET,
    SITE_DOMAIN,
    SNS_TOPIC_NAME,
    WAF_NAME,
)


class TestAccount:
    def test_running_against_the_expected_account(self, account_id):
        if not EXPECTED_ACCOUNT_ID:
            pytest.skip(
                "set JGREEN_AWS_ACCOUNT_ID to assert the suite runs against the "
                "intended account; the ID is kept out of this public repository"
            )
        assert account_id == EXPECTED_ACCOUNT_ID, (
            f"Connected to account {account_id}, expected {EXPECTED_ACCOUNT_ID}. "
            "Refusing to assert against the wrong account."
        )


class TestCloudFront:
    def test_distribution_is_deployed(self, distribution):
        assert distribution["Status"] == "Deployed"

    def test_distribution_is_enabled(self, distribution):
        assert distribution["DistributionConfig"]["Enabled"] is True

    def test_serves_the_apex_and_www_aliases(self, distribution):
        aliases = distribution["DistributionConfig"]["Aliases"]["Items"]
        assert SITE_DOMAIN in aliases
        assert f"www.{SITE_DOMAIN}" in aliases

    def test_web_acl_is_attached_and_matches_the_waf(self, distribution, web_acl):
        attached = distribution["DistributionConfig"].get("WebACLId", "")
        assert attached, "No WAF Web ACL is attached to the distribution"
        assert attached == web_acl["ARN"], (
            f"Distribution points at {attached!r}, but {WAF_NAME} is {web_acl['ARN']!r}"
        )

    def test_viewers_are_redirected_to_https(self, distribution):
        behaviour = distribution["DistributionConfig"]["DefaultCacheBehavior"]
        assert behaviour["ViewerProtocolPolicy"] in {"redirect-to-https", "https-only"}

    def test_origin_uses_origin_access_control(self, distribution):
        origins = distribution["DistributionConfig"]["Origins"]["Items"]
        site_origin = next(o for o in origins if SITE_BUCKET in o["DomainName"])
        assert site_origin.get("OriginAccessControlId"), (
            "S3 origin is not fronted by an Origin Access Control"
        )

    def test_uses_the_cheapest_price_class(self, distribution):
        assert distribution["DistributionConfig"]["PriceClass"] == "PriceClass_100"

    # The bucket is private behind OAC and the caller is never granted
    # s3:ListBucket, so S3 answers a missing key with 403 AccessDenied rather
    # than 404 NoSuchKey. Without these mappings CloudFront passed that
    # straight through, and every unknown URL returned raw S3 error XML with a
    # 403 -- which reads to a crawler as "you are not allowed" rather than
    # "this page does not exist".
    @pytest.mark.parametrize("error_code", [403, 404])
    def test_missing_pages_are_served_as_404(self, distribution, error_code):
        responses = distribution["DistributionConfig"]["CustomErrorResponses"]
        assert responses["Quantity"] > 0, "no custom error responses configured"
        match = next(
            (r for r in responses["Items"] if r["ErrorCode"] == error_code), None
        )
        assert match is not None, f"{error_code} is not remapped"
        assert match["ResponseCode"] == "404", (
            f"{error_code} does not answer with a 404 status"
        )
        assert match["ResponsePagePath"] == "/404.html"


class TestSiteBucket:
    def test_all_public_access_is_blocked(self, s3):
        config = s3.get_public_access_block(Bucket=SITE_BUCKET)[
            "PublicAccessBlockConfiguration"
        ]
        for setting in (
            "BlockPublicAcls",
            "BlockPublicPolicy",
            "IgnorePublicAcls",
            "RestrictPublicBuckets",
        ):
            assert config[setting] is True, f"{setting} is not enabled on {SITE_BUCKET}"

    def test_versioning_is_enabled(self, s3):
        # Versioning is the recovery path for an accidental `s3 sync --delete`,
        # and task 6 relies on it as the durable copy for media assets.
        status = s3.get_bucket_versioning(Bucket=SITE_BUCKET).get("Status")
        assert status == "Enabled"

    def test_old_versions_expire_in_14_days_and_the_newest_3_in_90(self, s3):
        # Every deploy re-uploads every file, media included, so old versions
        # piled up without limit (4.5 GB of them by October 2026). The newest
        # 3 old versions of each key get longer: once an asset is deleted from
        # media/, they are the only copy left.
        rules = s3.get_bucket_lifecycle_configuration(Bucket=SITE_BUCKET)["Rules"]
        whole_bucket = {
            (
                r["NoncurrentVersionExpiration"]["NoncurrentDays"],
                r["NoncurrentVersionExpiration"].get("NewerNoncurrentVersions"),
            )
            for r in rules
            if r["Status"] == "Enabled" and not r.get("Filter", {}).get("Prefix")
            and "NoncurrentVersionExpiration" in r
        }
        assert whole_bucket == {(14, 3), (90, None)}

    def test_lifecycle_never_expires_a_current_object(self, s3):
        # A current-version Expiration would delete the live site, and the only
        # durable copy of every media asset with it.
        rules = s3.get_bucket_lifecycle_configuration(Bucket=SITE_BUCKET)["Rules"]
        for rule in rules:
            expiration = rule.get("Expiration", {})
            assert "Days" not in expiration and "Date" not in expiration, (
                f"lifecycle rule {rule.get('ID')!r} expires current objects"
            )

    def test_default_encryption_is_configured(self, s3):
        rules = s3.get_bucket_encryption(Bucket=SITE_BUCKET)[
            "ServerSideEncryptionConfiguration"
        ]["Rules"]
        algorithms = {
            rule["ApplyServerSideEncryptionByDefault"]["SSEAlgorithm"] for rule in rules
        }
        assert algorithms & {"AES256", "aws:kms"}

    def test_bucket_is_not_publicly_readable(self, s3):
        try:
            status = s3.get_bucket_policy_status(Bucket=SITE_BUCKET)["PolicyStatus"]
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"NoSuchBucketPolicy"}:
                return  # No policy at all is also not public.
            raise
        assert status["IsPublic"] is False


class TestWaf:
    def test_web_acl_exists(self, web_acl):
        assert web_acl["Name"] == WAF_NAME

    def test_default_action_is_allow(self, web_acl):
        assert "Allow" in web_acl["DefaultAction"]

    def test_has_a_rate_limit_rule(self, web_acl):
        rules = [r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"]]
        assert rules, "No rate-based rule found on the Web ACL"

    def test_rate_limit_is_1000_requests_per_300_seconds(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        statement = rule["Statement"]["RateBasedStatement"]

        assert statement["Limit"] == 1000
        # AWS defaults the evaluation window to 300s when Terraform omits it.
        assert statement.get("EvaluationWindowSec", 300) == 300
        assert statement["AggregateKeyType"] == "IP"

    def test_rate_limit_rule_blocks(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        assert "Block" in rule["Action"]

    # A plain Block answers 403. CloudFront remaps 403 to 404 so a missing
    # object reads as "gone" rather than "forbidden" -- and that remapped page
    # is CACHED BY PATH, not by client. One rate-limited IP therefore poisons
    # the cache with 404s served to everyone. Answering 429 avoids both halves:
    # CloudFront only rewrites the codes it is given (403, 404), and it caches
    # error responses only for 400/403/404/405/414/416/500-504, which excludes
    # 429.
    def test_rate_limit_answers_429_not_403(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        custom = rule["Action"]["Block"].get("CustomResponse")
        assert custom is not None, "rate limit falls back to a bare 403"
        assert custom["ResponseCode"] == 429

    def test_rate_limit_tells_the_client_when_to_retry(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        headers = {
            h["Name"].lower(): h["Value"]
            for h in rule["Action"]["Block"]["CustomResponse"].get("ResponseHeaders", [])
        }
        assert "retry-after" in headers, "no Retry-After, so a client cannot back off politely"
        assert int(headers["retry-after"]) > 0

    def test_rate_limit_response_is_not_stored(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        headers = {
            h["Name"].lower(): h["Value"]
            for h in rule["Action"]["Block"]["CustomResponse"].get("ResponseHeaders", [])
        }
        assert "no-store" in headers.get("cache-control", "")

    def test_rate_limit_says_why_in_the_body(self, web_acl):
        rule = next(r for r in web_acl["Rules"] if "RateBasedStatement" in r["Statement"])
        key = rule["Action"]["Block"]["CustomResponse"].get("CustomResponseBodyKey")
        assert key, "no custom body, so the client is told nothing"
        body = web_acl.get("CustomResponseBodies", {}).get(key, {})
        assert "rate" in body.get("Content", "").lower()

    def test_metrics_are_enabled(self, web_acl):
        assert web_acl["VisibilityConfig"]["CloudWatchMetricsEnabled"] is True


class TestBillingAlerts:
    def test_sns_topic_exists(self, sns, account_id):
        expected = f"arn:aws:sns:us-east-1:{account_id}:{SNS_TOPIC_NAME}"
        arns = []
        paginator = sns.get_paginator("list_topics")
        for page in paginator.paginate():
            arns.extend(topic["TopicArn"] for topic in page["Topics"])
        assert expected in arns

    def test_sns_topic_has_a_confirmed_subscription(self, sns, account_id):
        arn = f"arn:aws:sns:us-east-1:{account_id}:{SNS_TOPIC_NAME}"
        subs = sns.list_subscriptions_by_topic(TopicArn=arn)["Subscriptions"]
        assert subs, "Billing alerts topic has no subscriptions — alarms notify nobody"
        assert any(
            s["SubscriptionArn"] != "PendingConfirmation" for s in subs
        ), "Every subscription is still pending confirmation"

    @pytest.mark.parametrize(
        ("alarm_name", "threshold"),
        [
            ("jgreen-one-cloudfront-cost", 5.0),
            ("jgreen-one-s3-cost", 2.0),
            ("jgreen-one-route53-cost", 1.0),
            ("jgreen-one-total-cost", 15.0),
        ],
    )
    def test_cost_alarm_threshold(self, alarms, alarm_name, threshold):
        assert alarm_name in alarms, f"Alarm {alarm_name} does not exist"
        assert alarms[alarm_name]["Threshold"] == threshold

    def test_exactly_four_cost_alarms_exist(self, alarms):
        cost_alarms = {name for name in alarms if name.endswith("-cost")}
        assert len(cost_alarms) == 4, f"Expected 4 cost alarms, found {sorted(cost_alarms)}"

    @pytest.mark.parametrize(
        "alarm_name",
        [
            "jgreen-one-cloudfront-cost",
            "jgreen-one-s3-cost",
            "jgreen-one-route53-cost",
            "jgreen-one-total-cost",
        ],
    )
    def test_alarm_notifies_the_billing_topic(self, alarms, alarm_name, account_id):
        expected = f"arn:aws:sns:us-east-1:{account_id}:{SNS_TOPIC_NAME}"
        assert expected in alarms[alarm_name]["AlarmActions"]

    @pytest.mark.parametrize(
        "alarm_name",
        [
            "jgreen-one-cloudfront-cost",
            "jgreen-one-s3-cost",
            "jgreen-one-route53-cost",
            "jgreen-one-total-cost",
        ],
    )
    def test_alarm_watches_estimated_charges(self, alarms, alarm_name):
        alarm = alarms[alarm_name]
        assert alarm["MetricName"] == "EstimatedCharges"
        assert alarm["Namespace"] == "AWS/Billing"


class TestBudget:
    def test_monthly_budget_is_twenty_dollars(self, budgets, account_id):
        budget = budgets.describe_budget(AccountId=account_id, BudgetName=BUDGET_NAME)[
            "Budget"
        ]
        assert budget["BudgetLimit"]["Amount"].startswith("20")
        assert budget["BudgetLimit"]["Unit"] == "USD"

    def test_budget_is_a_monthly_cost_budget(self, budgets, account_id):
        budget = budgets.describe_budget(AccountId=account_id, BudgetName=BUDGET_NAME)[
            "Budget"
        ]
        assert budget["BudgetType"] == "COST"
        assert budget["TimeUnit"] == "MONTHLY"

    def test_budget_has_notifications_configured(self, budgets, account_id):
        notifications = budgets.describe_notifications_for_budget(
            AccountId=account_id, BudgetName=BUDGET_NAME
        )["Notifications"]
        assert notifications, "Budget has no notifications — it will alert nobody"


class TestViewerRequestFunction:
    """The edge function that runs on every request to the site.

    An unhandled exception in it returns HTTP 503 for every request, so these
    assert the *published* code, not the source on disk: a function can be
    edited locally and never applied, and the distribution serves whatever was
    last published to LIVE.
    """

    @staticmethod
    def _live_code(cloudfront) -> str:
        return (
            cloudfront.get_function(Name="subdirectory-index-rewrite", Stage="LIVE")["FunctionCode"]
            .read()
            .decode("utf-8")
        )

    def test_the_function_is_attached_to_the_distribution(self, distribution):
        behaviour = distribution["DistributionConfig"]["DefaultCacheBehavior"]
        associations = behaviour["FunctionAssociations"]
        events = {
            item["EventType"]: item["FunctionARN"] for item in associations.get("Items", [])
        }
        assert "viewer-request" in events, "no viewer-request function is attached"
        assert events["viewer-request"].endswith(":function/subdirectory-index-rewrite")

    def test_published_code_redirects_www_to_the_apex(self, cloudfront):
        code = self._live_code(cloudfront)
        assert "www." in code, "the published function has no www check"
        assert "301" in code, "the published function issues no redirect"
        assert "https://jgreen.one" in code, "no absolute apex target in the published function"

    def test_published_code_anchors_the_www_check_at_the_start(self, cloudfront):
        """A containment test would match the apex and loop every request."""
        code = self._live_code(cloudfront)
        assert "indexOf('www.') === 0" in code, (
            "the www check is not anchored; a host merely containing 'www' would "
            "match, and an unanchored check risks redirecting the apex to itself"
        )

    def test_published_code_is_es5(self, cloudfront):
        """cloudfront-js-1.0 is ES5.1. Modern syntax fails at parse time, which
        returns 503 for every request rather than failing at publish."""
        code = self._live_code(cloudfront)
        body = "\n".join(
            line for line in code.splitlines() if not line.strip().startswith("//")
        )
        for token in ("const ", "let ", "=>", "`"):
            assert token not in body, f"{token!r} is not valid in cloudfront-js-1.0"
