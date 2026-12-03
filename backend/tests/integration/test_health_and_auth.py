def test_health_and_security_headers(client) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database_ok"] is True
    assert body["version"] == "0.1.0"
    assert "sandbox_isolation" in body
    assert body["snapshot_mode_verified"] is True
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert "Content-Security-Policy" in res.headers


def test_auth_signup_login_and_rbac(client) -> None:
    # First registered user becomes admin
    admin_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "admin@example.com",
            "full_name": "Admin User",
            "password": "StrongAdminPassword123!",
        },
    )
    assert admin_res.status_code == 201
    admin_data = admin_res.json()
    assert admin_data["user"]["role"] == "admin"
    admin_token = admin_data["access_token"]

    # Second registered user becomes engineer
    eng_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "eng@example.com",
            "full_name": "Engineer User",
            "password": "StrongEngineerPassword123!",
        },
    )
    assert eng_res.status_code == 201
    eng_data = eng_res.json()
    assert eng_data["user"]["role"] == "engineer"
    eng_token = eng_data["access_token"]
    eng_id = eng_data["user"]["id"]

    # Duplicate email fails with 409
    dup_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "eng@example.com",
            "full_name": "Engineer Dup",
            "password": "StrongEngineerPassword123!",
        },
    )
    assert dup_res.status_code == 409

    # Unauthenticated access rejected
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/repositories").status_code == 401

    # Engineer cannot access admin endpoint
    assert (
        client.get(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {eng_token}"},
        ).status_code
        == 403
    )

    # Admin can list users and downgrade engineer to viewer
    users_res = client.get(
        "/api/v1/admin/users",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert users_res.status_code == 200
    assert len(users_res.json()) == 2

    patch_res = client.patch(
        f"/api/v1/admin/users/{eng_id}/role",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"role": "viewer"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["role"] == "viewer"

    # Viewer cannot mutate repositories
    viewer_post = client.post(
        "/api/v1/repositories",
        headers={"Authorization": f"Bearer {eng_token}"},
        json={"github_url": "https://github.com/pallets/flask"},
    )
    assert viewer_post.status_code == 403

    # Login with valid and invalid password
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "eng@example.com", "password": "WrongPassword123!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "eng@example.com", "password": "StrongEngineerPassword123!"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["role"] == "viewer"
    assert "tf_refresh" in good_login.cookies

    # Refresh token rotation via httpOnly cookie issues a new access token
    refresh_res = client.post("/api/v1/auth/refresh")
    assert refresh_res.status_code == 200
    assert refresh_res.json()["user"]["email"] == "eng@example.com"
    assert refresh_res.json()["access_token"]

    # Logout clears httpOnly cookie so subsequent refresh fails with 401
    logout_res = client.post("/api/v1/auth/logout")
    assert logout_res.status_code == 204
    expired_refresh = client.post("/api/v1/auth/refresh")
    assert expired_refresh.status_code == 401
