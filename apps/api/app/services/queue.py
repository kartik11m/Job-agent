"""Redis BullMQ queue producer service."""

import json
import os
import time
import uuid
from typing import Any
from redis.asyncio import Redis

QUEUE_NAME = "application-submission"


async def enqueue_submission_job(
    redis: Redis | None,
    job_data: dict[str, Any],
) -> str | None:
    """
    Enqueues a job into Redis matching BullMQ's structure.
    This allows BullMQ workers in Node.js/TypeScript to seamlessly consume jobs
    produced by Python FastAPI.
    """
    if redis is None:
        return None

    job_id = str(uuid.uuid4())
    timestamp = int(time.time() * 1000)

    # BullMQ Job Hash
    job_key = f"bull:{QUEUE_NAME}:{job_id}"
    job_hash_data = {
        "name": "submit",
        "data": json.dumps(job_data),
        "opts": json.dumps({"attempts": 3, "backoff": {"type": "exponential", "delay": 5000}}),
        "timestamp": str(timestamp),
        "delay": "0",
        "priority": "0",
    }

    try:
        # Create hash and push to BullMQ wait list
        await redis.hset(job_key, mapping=job_hash_data)
        await redis.lpush(f"bull:{QUEUE_NAME}:wait", job_id)
        # Notify BullMQ worker on Redis pub/sub
        await redis.publish(f"bull:{QUEUE_NAME}:wait", job_id)
        return job_id
    except Exception as e:
        print(f"[Queue] Failed to enqueue job {job_id}: {e}")
        return None
