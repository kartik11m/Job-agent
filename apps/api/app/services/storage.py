import os
from pathlib import Path
from typing import BinaryIO

try:
    import boto3
    from botocore.config import Config
    from botocore.exceptions import ClientError
    HAS_BOTO3 = True
except ImportError:
    HAS_BOTO3 = False

S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL", "http://localhost:9000")
S3_ACCESS_KEY = os.getenv("MINIO_ROOT_USER", "jobagent")
S3_SECRET_KEY = os.getenv("MINIO_ROOT_PASSWORD", "jobagent-local-dev")
S3_BUCKET = os.getenv("S3_BUCKET_NAME", "job-agent-resumes")
LOCAL_FALLBACK_DIR = Path("scratch/uploads")


def get_s3_client():
    if not HAS_BOTO3:
        return None
    return boto3.client(
        "s3",
        endpoint_url=S3_ENDPOINT_URL,
        aws_access_key_id=S3_ACCESS_KEY,
        aws_secret_access_key=S3_SECRET_KEY,
        config=Config(signature_version="s3v4"),
        region_name="us-east-1",
    )


def ensure_bucket_exists(bucket_name: str = S3_BUCKET) -> bool:
    client = get_s3_client()
    if not client:
        LOCAL_FALLBACK_DIR.mkdir(parents=True, exist_ok=True)
        return True
    try:
        client.head_bucket(Bucket=bucket_name)
        return True
    except ClientError:
        try:
            client.create_bucket(Bucket=bucket_name)
            return True
        except Exception:
            LOCAL_FALLBACK_DIR.mkdir(parents=True, exist_ok=True)
            return False
    except Exception:
        LOCAL_FALLBACK_DIR.mkdir(parents=True, exist_ok=True)
        return False


def upload_file_bytes(
    file_bytes: bytes,
    storage_key: str,
    content_type: str = "application/pdf",
    bucket_name: str = S3_BUCKET,
) -> str:
    """Uploads file bytes to S3/MinIO or falls back to local storage."""
    client = get_s3_client()
    if client:
        try:
            ensure_bucket_exists(bucket_name)
            client.put_object(
                Bucket=bucket_name,
                Key=storage_key,
                Body=file_bytes,
                ContentType=content_type,
            )
            return storage_key
        except Exception:
            pass  # Fall back to local file system

    # Local fallback
    LOCAL_FALLBACK_DIR.mkdir(parents=True, exist_ok=True)
    local_path = LOCAL_FALLBACK_DIR / storage_key.replace("/", "_")
    local_path.write_bytes(file_bytes)
    return str(local_path)


def delete_file_object(storage_key: str, bucket_name: str = S3_BUCKET) -> bool:
    client = get_s3_client()
    if client:
        try:
            client.delete_object(Bucket=bucket_name, Key=storage_key)
            return True
        except Exception:
            pass

    local_path = LOCAL_FALLBACK_DIR / storage_key.replace("/", "_")
    if local_path.exists():
        try:
            local_path.unlink()
            return True
        except Exception:
            return False
    return False


def get_download_url(storage_key: str, bucket_name: str = S3_BUCKET, expires_in: int = 3600) -> str:
    client = get_s3_client()
    if client:
        try:
            return client.generate_presigned_url(
                "get_object",
                Params={"Bucket": bucket_name, "Key": storage_key},
                ExpiresIn=expires_in,
            )
        except Exception:
            pass
    # If using local fallback or presigned URL unavailable, return a relative API path
    return f"/api/v1/resumes/raw/{storage_key}"


def read_file_bytes(storage_key: str, max_bytes: int) -> bytes:
    root = LOCAL_FALLBACK_DIR.resolve()
    local = Path(storage_key).resolve()
    if not local.is_relative_to(root):
        local = (root / storage_key.replace("/", "_")).resolve()
    if local.is_relative_to(root) and local.is_file():
        with local.open("rb") as file:
            data = file.read(max_bytes + 1)
    else:
        client = get_s3_client()
        if client is None:
            raise FileNotFoundError("Upload is unavailable")
        stream = client.get_object(Bucket=S3_BUCKET, Key=storage_key)["Body"]
        try:
            data = stream.read(max_bytes + 1)
        finally:
            stream.close()
    if not data or len(data) > max_bytes:
        raise ValueError("Upload is empty or exceeds the attachment size limit")
    return data
