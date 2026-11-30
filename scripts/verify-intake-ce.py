"""Read public release metadata and check the ACE Music package in official CE."""

import base64
import hashlib
from http.client import HTTPException
import io
import json
import secrets
import sys
import tarfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

PIECES = (
    ("veo", "0.1.1"),
    ("google-search", "0.1.0"),
    ("wan", "0.1.0"),
)
ACE_MUSIC = "@acedatacloud/piece-acemusic"
OUT = Path("artifacts")


def save(name, value):
    OUT.mkdir(exist_ok=True)
    (OUT / f"ce-intake-{name}.json").write_text(json.dumps(value, indent=2) + "\n")


def fetch(url, timeout=30):
    with urlopen(url, timeout=timeout) as response:
        return response.read()


def read_release(piece):
    slug, version = piece
    name = f"@acedatacloud/piece-{slug}"
    url = f"https://registry.npmjs.org/{quote(name, safe='')}/{version}"
    package = json.loads(fetch(url))
    assert (package["name"], package["version"]) == (name, version)
    assert package["repository"]["url"].startswith("git+https://github.com/AceDataCloud/")
    dist = package["dist"]
    archive = fetch(dist["tarball"])
    integrity = "sha512-" + base64.b64encode(hashlib.sha512(archive).digest()).decode()
    assert integrity == dist["integrity"]
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as reader:
        manifest = json.load(reader.extractfile("package/package.json"))
        assert (manifest["name"], manifest["version"]) == (name, package["version"])
        examples = []
        for member in reader.getmembers():
            if member.isfile() and member.name.startswith("package/examples/") and member.name.endswith(".json"):
                value = json.load(reader.extractfile(member))
                flows = value.get("flows", []) if isinstance(value, dict) else []
                for flow in flows:
                    if isinstance(flow, dict) and flow.get("trigger"):
                        examples.append({"path": member.name, "flow": flow})
        save(f"example-{slug}", examples)
    return {
        "name": name,
        "version": package["version"],
        "repository": package["repository"]["url"],
        "tarball": dist["tarball"],
        "integrity": integrity,
        "sha256": hashlib.sha256(archive).hexdigest(),
        "bytes": len(archive),
        "gitHead": package.get("gitHead"),
        "attestation": dist.get("attestations", {}).get("url"),
    }


def registry():
    with ThreadPoolExecutor(max_workers=5) as executor:
        rows = list(executor.map(read_release, PIECES))
    save("registry", rows)
    for row in rows:
        print(f"{row['name']}@{row['version']} integrity verified")


def request(path, body=None, token=None, timeout=190):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(
        "http://127.0.0.1:39128/api/v1" + path,
        headers=headers,
        data=json.dumps(body).encode() if body is not None else None,
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            payload = response.read()
            return response.status, json.loads(payload) if payload else None
    except HTTPError as error:
        raise RuntimeError(f"CE returned HTTP {error.code} for {path.split('?')[0]}") from None


def install():
    rows = json.loads((OUT / "ce-intake-registry.json").read_text())
    piece = next(row for row in rows if row["name"] == ACE_MUSIC)
    readiness_error = "no response"
    for _ in range(90):
        try:
            status, _ = request("/flags", timeout=5)
            if status == 200:
                break
        except (OSError, HTTPException, RuntimeError, json.JSONDecodeError) as error:
            readiness_error = type(error).__name__
            time.sleep(2)
    else:
        raise RuntimeError(f"Official CE did not become ready ({readiness_error})")
    status, auth = request("/authentication/sign-up", {
        "email": "ace-ci-validation@example.com",
        "password": secrets.token_urlsafe(24),
        "firstName": "Ace", "lastName": "Validation",
        "trackEvents": False, "newsLetter": False,
    })
    assert status in (200, 201) and auth["platformRole"] == "ADMIN"
    token, project = auth["token"], auth["projectId"]

    def add_piece(name, version):
        return request("/pieces", {"packageType": "REGISTRY", "scope": "PLATFORM",
                                   "pieceName": name, "pieceVersion": version}, token)

    manual_status, _ = add_piece("@activepieces/piece-manual-trigger", "0.0.8")
    assert manual_status == 201
    install_status, metadata = add_piece(ACE_MUSIC, piece["version"])
    assert install_status == 201
    assert (metadata["name"], metadata["version"]) == (ACE_MUSIC, piece["version"])
    flow = json.loads((OUT / "ce-intake-ace-fixture.json").read_text())["flows"][0]
    status, created = request("/flows", {"projectId": project, "displayName": flow["displayName"]}, token)
    assert status in (200, 201)
    import_status, imported = request(
        f"/flows/{created['id']}?projectId={project}",
        {"type": "IMPORT_FLOW", "request": {
            "displayName": flow["displayName"], "trigger": flow["trigger"],
            "schemaVersion": flow["schemaVersion"], "notes": flow.get("notes", []),
        }}, token,
    )
    assert import_status == 200
    create = imported["version"]["trigger"]["nextAction"]["settings"]
    lookup = imported["version"]["trigger"]["nextAction"]["nextAction"]["settings"]
    assert create["pieceVersion"] == lookup["pieceVersion"] == piece["version"]
    assert create["input"]["auth"] == lookup["input"]["auth"] == ""
    assert create["errorHandlingOptions"]["retryOnFailure"]["value"] is False
    assert (lookup["input"].get("taskId") or lookup["input"].get("task_id")) == "{{step_1['output']['task_id']}}"
    evidence = {
        "host_image": "activepieces/activepieces:0.94.0",
        "package": ACE_MUSIC, "version": piece["version"],
        "install_status": install_status, "import_status": import_status,
        "actions": list(metadata["actions"]),
        "empty_connections": True, "same_task_id": True,
        "creation_retries_disabled": True, "service_actions_executed": 0,
    }
    save("host", evidence)
    print(json.dumps(evidence))


if __name__ == "__main__":
    {"registry": registry, "install": install}[sys.argv[1]]()
