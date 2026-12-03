"""Artifact storage: the S3-compatible store behaves like the local content-addressed store."""

from __future__ import annotations

import dataclasses
import io

import pytest

from mortgage.db import Settings
from mortgage.errors import Invalid
from mortgage.services.artifacts import ObjectStore, S3ObjectStore, open_store


class NotFound(Exception):
    def __init__(self) -> None:
        self.response = {"Error": {"Code": "404"}}


class FakeS3:
    """Just enough of the boto3 S3 client: head_object, put_object, get_object."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}
        self.puts = 0

    def head_object(self, Bucket, Key):  # noqa: N803 - boto3 argument names
        if (Bucket, Key) not in self.objects:
            raise NotFound()
        return {}

    def put_object(self, Bucket, Key, Body, **_):  # noqa: N803
        self.puts += 1
        self.objects[(Bucket, Key)] = bytes(Body)

    def get_object(self, Bucket, Key):  # noqa: N803
        return {"Body": io.BytesIO(self.objects[(Bucket, Key)])}


def test_s3_store_matches_local_keys_and_never_overwrites(tmp_path):
    fake = FakeS3()
    s3 = S3ObjectStore("artifacts", "tenant-data/", client=fake)
    local = ObjectStore(tmp_path)
    digest, key = s3.put(b'{"cd": 1}')
    assert (digest, key) == local.put(b'{"cd": 1}')
    assert ("artifacts", f"tenant-data/{key}") in fake.objects
    assert s3.put(b'{"cd": 1}') == (digest, key) and fake.puts == 1  # same content → no second write
    assert s3.get(key, digest) == b'{"cd": 1}'


def test_s3_store_detects_tampering():
    fake = FakeS3()
    s3 = S3ObjectStore("artifacts", client=fake)
    digest, key = s3.put(b"original")
    fake.objects[("artifacts", key)] = b"tampered"
    with pytest.raises(Invalid) as err:
        s3.get(key, digest)
    assert err.value.code == "ARTIFACT_INTEGRITY"


def test_s3_store_propagates_errors_other_than_missing():
    class Denied(FakeS3):
        def head_object(self, Bucket, Key):  # noqa: N803
            raise PermissionError("403")

    with pytest.raises(PermissionError):
        S3ObjectStore("artifacts", client=Denied()).put(b"x")


def test_open_store_selects_backend(tmp_path, monkeypatch):
    base = Settings(database_url="sqlite://", artifact_dir=tmp_path, demo_mode=True, view_url_secret=b"x")
    assert isinstance(open_store(base), ObjectStore)
    captured = {}
    monkeypatch.setattr(S3ObjectStore, "__init__", lambda self, bucket, prefix="", **kw: captured.update(bucket=bucket, prefix=prefix, **kw))
    store = open_store(dataclasses.replace(base, artifact_store="s3://verdict-artifacts/prod", s3_endpoint_url="https://ewr1.vultrobjects.com"))
    assert isinstance(store, S3ObjectStore)
    assert captured == {"bucket": "verdict-artifacts", "prefix": "prod", "endpoint_url": "https://ewr1.vultrobjects.com", "region": None}
