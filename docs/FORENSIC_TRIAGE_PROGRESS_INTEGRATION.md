# Forensic Triage Progress Tracking - Integration Guide

Complete integration guide for adding real-time progress tracking to Forensic Triage Collection tool with persistent state across page refreshes.

## Features

- ✅ Real-time progress bar with percentage
- ✅ Persistent state across page refreshes
- ✅ Multiple concurrent flows support
- ✅ Auto-resume progress after reload
- ✅ Auto-download when ready
- ✅ Auto-close browser tab after download
- ✅ Beautiful UI with animations

## Architecture

```
┌─────────────┐         ┌──────────────┐         ┌─────────────┐
│  Frontend   │ ←─Poll─→│   Backend    │ ←─gRPC─→│ Velociraptor│
│             │         │              │         │   Server    │
│  - Progress │         │  - Tracking  │         │             │
│  - Polling  │         │  - State     │         │  - Flows    │
│  - UI       │         │  - API       │         │  - VFS      │
└─────────────┘         └──────────────┘         └─────────────┘
```

## Files Included

### Backend (Python)
- `Forensic_Triage_Progress.py` - Core progress tracking logic
- `forensic_triage_progress_api.py` - FastAPI endpoints

### Frontend (JavaScript/CSS)
- `forensic_triage_progress_frontend.js` - Client-side tracking
- `forensic_triage_progress.css` - UI styling

## Integration Steps

### Step 1: Backend Setup

#### Add to your FastAPI app:

```python
# In your main API file (e.g., velociraptor_api.py)

from fastapi import FastAPI
from forensic_triage_progress_api import router as progress_router

app = FastAPI()

# Include the progress router
app.include_router(progress_router)
```

This adds these endpoints:
- `POST /api/forensic-triage/start-tracking`
- `GET /api/forensic-triage/progress/{client_id}/{flow_id}`
- `GET /api/forensic-triage/state/{client_id}/{flow_id}`
- `GET /api/forensic-triage/active-flows`
- `POST /api/forensic-triage/prepare-download`
- `DELETE /api/forensic-triage/state/{client_id}/{flow_id}`

### Step 2: Frontend Setup

#### Add to your HTML:

```html
<!DOCTYPE html>
<html>
<head>
    <!-- Include CSS -->
    <link rel="stylesheet" href="forensic_triage_progress.css">
</head>
<body>
    <!-- Progress bars will appear here -->
    <div id="forensic-triage-progress-container"></div>

    <!-- Include JavaScript -->
    <script src="forensic_triage_progress_frontend.js"></script>
</body>
</html>
```

#### When user starts Forensic Triage Collection:

```javascript
// After successfully starting the collection flow
const clientId = "C.1dacb68f8d6a6c22";
const flowId = "F.D51EQTEQR09CO";
const hostname = "DESKTOP-ABC123";

// Start tracking
await startForensicTriageTracking(clientId, flowId, hostname);
```

### Step 3: State Persistence (Production)

For production, replace the in-memory state store with Redis or Database:

```python
# In Forensic_Triage_Progress.py

import redis

# Redis connection
redis_client = redis.Redis(host='localhost', port=6379, db=0)

def save_flow_state(client_id: str, flow_id: str, state_data: Dict):
    """Save flow state to Redis"""
    key = f"forensic_triage:{client_id}:{flow_id}"
    state_data['last_updated'] = datetime.now().isoformat()
    redis_client.setex(
        key,
        3600,  # Expire after 1 hour
        json.dumps(state_data)
    )

def get_flow_state(client_id: str, flow_id: str) -> Optional[Dict]:
    """Get saved flow state from Redis"""
    key = f"forensic_triage:{client_id}:{flow_id}"
    data = redis_client.get(key)
    if data:
        return json.loads(data)
    return None
```

Or use PostgreSQL/SQLite:

```python
# Database model
class ForensicTriageState(Base):
    __tablename__ = "forensic_triage_states"

    id = Column(Integer, primary_key=True)
    client_id = Column(String)
    flow_id = Column(String, unique=True)
    status = Column(String)
    progress_percent = Column(Integer)
    download_url = Column(String, nullable=True)
    state_data = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, onupdate=datetime.utcnow)
```

## Usage Examples

### Example 1: Start Tracking When User Selects Tool

```javascript
// In your Forensic Triage tool UI
async function onForensicTriageStart(client) {
    // Start the collection (your existing code)
    const response = await fetch('/api/collect/forensic-triage', {
        method: 'POST',
        body: JSON.stringify({
            client_id: client.client_id,
            artifacts: ['Windows.KapeFiles.Targets']
        })
    });

    const result = await response.json();
    const flowId = result.flow_id;

    // Start progress tracking
    await startForensicTriageTracking(
        client.client_id,
        flowId,
        client.hostname
    );
}
```

### Example 2: Restore Progress on Page Load

```javascript
// Automatically called on page load (DOMContentLoaded)
// Already included in forensic_triage_progress_frontend.js

// Or manually call:
await restoreActiveFlows();
```

### Example 3: Dismiss Progress After Download

```javascript
// User clicks close button (already wired up)
// Or manually:
dismissProgress(clientId, flowId);
```

## API Reference

### Start Tracking

**POST** `/api/forensic-triage/start-tracking`

Request:
```json
{
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO"
}
```

Response:
```json
{
    "success": true,
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO",
    "status": "RUNNING",
    "progress_percent": 15,
    "total_rows": 1250,
    "uploaded_bytes": 45000000,
    "expected_bytes": 300000000,
    "duration_seconds": 45,
    "is_complete": false,
    "has_error": false
}
```

### Get Progress (Polling)

**GET** `/api/forensic-triage/progress/{client_id}/{flow_id}`

Response:
```json
{
    "success": true,
    "status": "RUNNING",
    "progress_percent": 45,
    "total_rows": 5420,
    "uploaded_bytes": 135000000,
    "expected_bytes": 300000000,
    "duration_seconds": 125,
    "is_complete": false
}
```

### Get Active Flows (On Page Load)

**GET** `/api/forensic-triage/active-flows`

Response:
```json
{
    "success": true,
    "flows": [
        {
            "client_id": "C.1dacb68f8d6a6c22",
            "flow_id": "F.D51EQTEQR09CO",
            "status": "RUNNING",
            "progress_percent": 65,
            "total_rows": 8500
        },
        {
            "client_id": "C.abc123def456",
            "flow_id": "F.XYZ987WVU",
            "status": "READY",
            "download_url": "https://..."
        }
    ]
}
```

## Status Flow

```
PENDING → RUNNING → PREPARING → READY → (downloaded/dismissed)
           ↓
         ERROR
```

- **PENDING**: Flow waiting to start
- **RUNNING**: Collection in progress (shows progress bar)
- **PREPARING**: Creating download package
- **READY**: Download available (shows download button)
- **FINISHED**: Collection complete
- **ERROR**: Flow failed

## Progress Calculation

Progress is calculated based on:
1. **Uploaded bytes vs Expected bytes** (primary)
2. **State** (FINISHED = 100%)

```python
if expected_bytes > 0:
    progress_percent = (uploaded_bytes / expected_bytes) * 100
elif state == 'FINISHED':
    progress_percent = 100
```

## Frontend Polling

- **Interval**: 3 seconds (configurable via `POLL_INTERVAL_MS`)
- **Max Duration**: 1 hour (configurable via `MAX_POLL_ATTEMPTS`)
- **Auto-stop**: When status becomes READY, FINISHED, or ERROR

To adjust polling:

```javascript
// In forensic_triage_progress_frontend.js
const POLL_INTERVAL_MS = 5000; // 5 seconds
const MAX_POLL_ATTEMPTS = 720;  // 1 hour at 5 sec intervals
```

## UI Customization

### Change Progress Bar Colors

```css
/* In forensic_triage_progress.css */

.progress-bar {
    background: linear-gradient(90deg, #2196f3, #64b5f6); /* Blue theme */
}

.status-running {
    background: #bbdefb;
    color: #1976d2;
}
```

### Change Layout

```css
/* Make progress bars wider */
.forensic-triage-progress {
    max-width: 1000px; /* Default: 800px */
}

/* Stack details vertically on mobile */
@media (max-width: 768px) {
    .progress-details {
        grid-template-columns: 1fr;
    }
}
```

## Auto-Download Behavior

When flow completes:
1. Progress reaches 100%
2. Status changes to PREPARING
3. Backend calls `create_flow_download()` via VQL
4. Status changes to READY
5. Download URL appears
6. Browser tab opens automatically (after 1 second)
7. Download starts
8. Tab closes automatically (after 3 seconds)

## Error Handling

### Flow Not Found
```javascript
// Shows error in UI
showError(clientId, flowId, 'Flow not found');
```

### Connection Lost
- Polling continues for 10 attempts
- Then shows "Lost connection to server"
- User can refresh page to restore

### Flow Failed on Velociraptor
- Status becomes ERROR
- Error message displayed in UI
- User can dismiss or retry

## Testing

### Test Backend

```bash
# Start test server
cd velociraptor_agent
python forensic_triage_progress_api.py

# Visit: http://localhost:8000/docs
```

### Test Frontend

```html
<!-- test.html -->
<!DOCTYPE html>
<html>
<head>
    <link rel="stylesheet" href="forensic_triage_progress.css">
</head>
<body>
    <div id="forensic-triage-progress-container"></div>

    <button onclick="testProgress()">Test Progress</button>

    <script src="forensic_triage_progress_frontend.js"></script>
    <script>
        async function testProgress() {
            await startForensicTriageTracking(
                'C.1dacb68f8d6a6c22',
                'F.D51EQTEQR09CO',
                'TEST-MACHINE'
            );
        }
    </script>
</body>
</html>
```

## Performance Considerations

### Backend
- Use Redis/Database for state storage (not in-memory)
- Add caching for flow queries
- Implement rate limiting on polling endpoint

### Frontend
- Polling every 3 seconds is reasonable
- Stops automatically when complete
- Uses requestAnimationFrame for smooth animations

## Troubleshooting

### Progress bar doesn't update
- Check browser console for errors
- Verify polling is active: `console.log(activePolls)`
- Check API endpoint is reachable

### Progress lost on refresh
- Verify `restoreActiveFlows()` is called on page load
- Check backend state storage is working
- Look for errors in `/api/forensic-triage/active-flows`

### Download doesn't start
- User must be logged into Velociraptor in browser
- Check popup blocker settings
- Verify download URL is correct

### Multiple progress bars for same flow
- Each flow should have unique container ID
- Check `getProgressContainerId()` logic

## Production Deployment

### Environment Variables

```bash
# .env
VELOCIRAPTOR_CONFIG=/path/to/api.config.yaml
REDIS_URL=redis://localhost:6379/0
POLL_INTERVAL_MS=3000
MAX_POLL_DURATION_SEC=3600
```

### Docker Setup

```dockerfile
# Dockerfile
FROM python:3.9-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Requirements

```txt
# requirements.txt
fastapi
uvicorn
pydantic
pyvelociraptor
grpc
redis
```

## Security

- ✅ All API endpoints should require authentication
- ✅ Validate client_id and flow_id formats
- ✅ Rate limit polling endpoints
- ✅ Sanitize user inputs
- ✅ Use HTTPS for production

## License

Same as parent project.

## Support

For issues:
1. Check browser console logs
2. Check backend logs
3. Verify Velociraptor server connectivity
4. Test API endpoints directly via `/docs`
