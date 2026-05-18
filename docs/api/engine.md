# Private engine HTTP contract

| Method and path | Success | Dependency failure |
| --- | --- | --- |
| GET /health/live | 200, status `ok` | Independent of database |
| GET /health/ready | 200, status `ready` | 503, status `unavailable` |

Both return a JSON object with one string field named `status`. Readiness verifies the connected database is at the expected Alembic revision. Liveness only indicates that the service can respond. Interactive local OpenAPI documentation is served at `/docs`.
