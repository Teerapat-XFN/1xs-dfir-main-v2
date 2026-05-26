# Memory Collection History Feature

## Overview

The Memory Collection History feature displays recent memory acquisition flows from Velociraptor, showing all `Windows.Memory.Acquisition` and `Linux.Memory.AVML` artifact executions from the last 24 hours (configurable).

## Architecture

### Frontend
**Location**: `src/components/MemoryCollection.jsx`

The frontend displays a table with recent memory collections including:
- Client hostname/ID
- Artifact name
- Flow ID
- Status (FINISHED, RUNNING, ERROR, PENDING)
- Start time
- Duration
- File size
- Download and VFS links

**Key Features**:
- Auto-loads on component mount
- Color-coded status badges
- Direct download links for completed collections
- VFS browser links for all collections
- Responsive table layout

### Backend
**Location**: `velociraptor_agent/memory_collection_api.py`

FastAPI router that provides:
- `/api/memory-collection/recent?hours=24` endpoint
- Queries Velociraptor via gRPC
- Filters flows by memory acquisition artifacts
- Returns collection metadata with status

## API Endpoint

### GET /api/memory-collection/recent

**Query Parameters**:
- `hours` (optional, default: 24): Number of hours to look back (1-168)

**Response Format**:
```json
{
  "success": true,
  "count": 2,
  "collections": [
    {
      "client_id": "C.1234567890abcdef",
      "hostname": "DESKTOP-ABC123",
      "artifact_name": "Windows.Memory.Acquisition",
      "flow_id": "F.1234567890",
      "status": "FINISHED",
      "create_time": 1703001234,
      "duration": 1820,
      "total_bytes": 8589934592,
      "download_url": "https://velociraptor:8001/api/v1/DownloadFlowResults?client_id=C.1234567890abcdef&flow_id=F.1234567890",
      "vfs_url": "https://velociraptor:8001/app/index.html?#/vfs/C.1234567890abcdef/clients/C.1234567890abcdef/collections/F.1234567890"
    }
  ]
}
```

**Status Values**:
- `FINISHED`: Collection completed successfully
- `RUNNING`: Collection in progress
- `ERROR`: Collection failed
- `PENDING`: Collection queued but not started

## Data Flow

1. **Frontend Load**:
   - Component mounts → `fetchRecentCollections()` called
   - API request sent to backend

2. **Backend Query**:
   - Calculates time threshold (now - N hours)
   - Queries Velociraptor for flows matching:
     - Created after threshold
     - Artifact names contain "Windows.Memory.Acquisition" or "Linux.Memory.AVML"
   - Retrieves hostname for each client
   - Builds download and VFS URLs

3. **Data Processing**:
   - Converts Velociraptor timestamps (nanoseconds) to Unix seconds
   - Formats duration from nanoseconds to seconds
   - Extracts total uploaded bytes

4. **Frontend Rendering**:
   - Displays in table format
   - Formats time as locale string
   - Formats bytes using `formatBytes()` helper
   - Shows status-specific icons and colors

## VQL Queries

The backend uses this VQL query to find memory flows:

```sql
LET memory_flows = SELECT * FROM foreach(
    row={
        SELECT client_id FROM clients() LIMIT 1000
    },
    query={
        SELECT
            client_id,
            session_id AS flow_id,
            State,
            create_time,
            active_time,
            execution_duration,
            total_collected_rows,
            total_uploaded_bytes,
            total_expected_uploaded_bytes,
            request.artifacts AS artifacts
        FROM flows(client_id=client_id)
        WHERE create_time > {threshold_nanos}
          AND (artifacts =~ 'Windows.Memory.Acquisition'
               OR artifacts =~ 'Linux.Memory.AVML')
    }
)

SELECT * FROM memory_flows
ORDER BY create_time DESC
LIMIT 100
```

## UI Components

### Recent Collections Table

**Columns**:
1. **Client** - Hostname with computer icon
2. **Artifact** - Artifact name in monospace font
3. **Flow ID** - Flow session ID in monospace
4. **Status** - Color-coded badge with icon
5. **Started** - Formatted date/time
6. **Duration** - Minutes and seconds (e.g., "30m 20s")
7. **Size** - Formatted bytes (e.g., "8.00 GB")
8. **Actions** - Download and VFS buttons

### Status Badges

**Styling** (from `MemoryCollection.css`):
```css
.status-badge.status-finished {
  background: #d1fae5;
  color: #065f46;
}

.status-badge.status-running {
  background: #dbeafe;
  color: #1e40af;
}

.status-badge.status-error {
  background: #fee2e2;
  color: #991b1b;
}

.status-badge.status-pending {
  background: #fef3c7;
  color: #92400e;
}
```

## Configuration

### Backend Configuration
The API uses the Velociraptor config from:
```
/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml
```

This path can be changed in `memory_collection_api.py`:
```python
def get_velociraptor_config(config_path="YOUR_PATH_HERE"):
    return pyvelociraptor.LoadConfigFile(config_path)
```

### Frontend Configuration
The API URL is configured via:
1. `window.APP_CONFIG.VELOCIRAPTOR_API_URL` (runtime config)
2. `process.env.REACT_APP_VELOCIRAPTOR_API_URL` (build-time)
3. Fallback: `http://localhost:9001`

## Testing

### Manual Testing
1. Start the backend server:
   ```bash
   cd velociraptor_agent
   uvicorn velociraptor_api:app --host 0.0.0.0 --port 9001 --reload
   ```

2. Test the API directly:
   ```bash
   curl "http://localhost:9001/api/memory-collection/recent?hours=24"
   ```

3. Or use the test script:
   ```bash
   ./velociraptor_agent/test_memory_collection_api.py
   ```

### Frontend Testing
1. Navigate to: Evidence Collection > Memory
2. Scroll down to "Recent Collections (24h)" section
3. Verify table displays with correct data
4. Test download and VFS links

## Troubleshooting

### No collections showing

**Possible causes**:
1. No memory acquisitions in last 24 hours
   - **Solution**: Run a memory acquisition, wait for completion
   - Or increase hours parameter: `?hours=168` (1 week)

2. Backend not querying correctly
   - **Solution**: Check backend logs for VQL errors
   - Verify Velociraptor connection in config

3. Frontend not fetching data
   - **Solution**: Check browser console for fetch errors
   - Verify API URL configuration

### Status shows RUNNING but collection is done

**Cause**: Velociraptor flow state not updated

**Solution**:
- Refresh the page
- Check flow status in Velociraptor UI
- Backend polls real-time state from Velociraptor

### Download links not working

**Cause**: Flow results not prepared

**Solution**:
- Wait for flow to reach FINISHED state
- Use VFS link to browse files manually
- Check Velociraptor server has results

## Future Enhancements

Potential improvements:
1. **Real-time Updates**: WebSocket connection for live status updates
2. **Filtering**: Filter by client, status, artifact type
3. **Pagination**: Support for >100 results
4. **Auto-refresh**: Periodic table updates every 30 seconds
5. **Export**: Export table data to CSV/JSON
6. **Search**: Search by hostname, flow ID, or artifact name
7. **Date Range Picker**: Custom date range instead of hours parameter
8. **Size Threshold**: Highlight unusually large/small memory dumps
9. **Retry Failed**: Button to retry failed collections
10. **Delete Old**: Bulk delete completed collections

## Related Files

**Frontend**:
- `src/components/MemoryCollection.jsx` - Main component
- `src/components/MemoryCollection.css` - Styles
- `src/App.jsx` - Routing and menu

**Backend**:
- `velociraptor_agent/memory_collection_api.py` - API router
- `velociraptor_agent/velociraptor_api.py` - Main FastAPI app
- `velociraptor_agent/test_memory_collection_api.py` - Test script

**Documentation**:
- `docs/MEMORY_COLLECTION_HISTORY.md` - This file
