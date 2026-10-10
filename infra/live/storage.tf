resource "aws_s3_bucket" "site" {
  bucket        = var.site_bucket_name
  force_destroy = false
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket                  = aws_s3_bucket.site.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "site" {
  bucket = aws_s3_bucket.site.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "site" {
  bucket = aws_s3_bucket.site.id
  versioning_configuration { status = "Enabled" }
}

# Every deploy re-uploads every file, media included, so without this old
# versions pile up without limit. An old version goes 14 days after it is
# replaced, except the newest 3 of each key, which stay for 90 days: once an
# asset is deleted from media/, they are its only copy. Nothing here touches a
# current object.
#
# One rule cannot give the newest 3 a different age limit, so there are two.
# Both match every version; where both apply S3 honours the shorter, and the
# first never applies to the newest 3.
resource "aws_s3_bucket_lifecycle_configuration" "site" {
  bucket = aws_s3_bucket.site.id

  # A noncurrent-version rule only means something once versioning is on.
  depends_on = [aws_s3_bucket_versioning.site]

  rule {
    id     = "expire-old-versions"
    status = "Enabled"
    filter {}

    noncurrent_version_expiration {
      noncurrent_days           = 14
      newer_noncurrent_versions = 3
    }
  }

  rule {
    id     = "expire-newest-old-versions"
    status = "Enabled"
    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}
