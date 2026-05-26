# Forensic Triage Collection - Auto Download Integration

Complete integration guide for adding automatic download functionality to Forensic Triage Collection tool.

## Overview

This integration provides a seamless workflow:
1. User selects Forensic Triage Collection
2. Velociraptor collects evidence
3. System auto-prepares download pack
4. Download link appears
5. Browser opens new tab and downloads file
6. Tab auto-closes when download starts

## Files Included

### Backend (Python)
- `Forensic_Triage_Workflow.py` - Main workflow logic
- `forensic_triage_api_endpoint.py` - FastAPI endpoints

### Frontend (JavaScript)
- `forensic_triage_frontend.js` - Browser automation

## Integration Steps

### Step 1: Backend Integration

Add the API endpoints to your FastAPI app:

```python
# In velociraptor_api.py or your main API file

from forensic_triage_api_endpoint import router as forensic_router

# Add to your FastAPI app
app.include_router(forensic_router)
```

This adds these endpoints:
- `POST /api/forensic-triage/prepare-download`
- `GET /api/forensic-triage/download-url/{client_id}/{flow_id}`

### Step 2: Frontend Integration

#### Option A: React/Vue Integration

```javascript
// In your Forensic Triage component

import { handleForensicTriageComplete } from './forensic_triage_frontend.js';

// When flow completes (after running collection)
const onFlowComplete = async (clientId, flowId) => {
    await handleForensicTriageComplete(clientId, flowId);
};
```

#### Option B: Vanilla JavaScript

```html
<script src="forensic_triage_frontend.js"></script>
<script>
// When your Forensic Triage Collection completes
function onTriageComplete(clientId, flowId) {
    handleForensicTriageComplete(clientId, flowId);
}
</script>
```

### Step 3: UI Modifications

Add a container for download status messages:

```html
<!-- In your Forensic Triage results section -->
<div id="forensic-triage-results">
    <!-- Download status will appear here -->
</div>
```

Add CSS for loading indicator:

```css
.loading-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 9999;
}

.loading-content {
    background: white;
    padding: 30px;
    border-radius: 8px;
    text-align: center;
}

.spinner {
    border: 4px solid #f3f3f3;
    border-top: 4px solid #3498db;
    border-radius: 50%;
    width: 40px;
    height: 40px;
    animation: spin 1s linear infinite;
    margin: 0 auto 20px;
}

@keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
}
```

## Complete Workflow Example

```javascript
// Example: Forensic Triage Tool execution

async function runForensicTriage(clientId, hostname) {
    try {
        // Step 1: Start collection
        console.log('Starting Forensic Triage Collection...');

        const response = await fetch('/api/triage/collect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                client_id: clientId,
                artifacts: [
                    'Windows.KapeFiles.Targets',
                    'Windows.Timeline.Prefetch',
                    // ... other artifacts
                ]
            })
        });

        const result = await response.json();
        const flowId = result.flow_id;

        console.log('Collection started. Flow ID:', flowId);

        // Step 2: Wait for completion (or poll status)
        // Your existing logic here...

        // Step 3: When complete, trigger auto-download
        console.log('Collection complete! Preparing download...');

        await handleForensicTriageComplete(clientId, flowId);

        console.log('Download workflow initiated!');

    } catch (error) {
        console.error('Error in forensic triage:', error);
        alert('Error: ' + error.message);
    }
}
```

## API Reference

### POST /api/forensic-triage/prepare-download

Prepare download and get URL.

**Request:**
```json
{
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO",
    "wait": false
}
```

**Response:**
```json
{
    "success": true,
    "download_url": "https://veloc-dfir.xyz/api/v1/DownloadVFSFile?...",
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO",
    "vfs_path": "fs:/downloads/C.xxx/F.xxx/file"
}
```

### GET /api/forensic-triage/download-url/{client_id}/{flow_id}

Get download URL for already-prepared collection.

**Response:**
```json
{
    "success": true,
    "download_url": "https://veloc-dfir.xyz/api/v1/DownloadVFSFile?...",
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO"
}
```

## Browser Tab Auto-Close

The download tab auto-closes after 3 seconds by default. This gives the browser enough time to start the download while keeping the UI clean.

To adjust the timeout:

```javascript
// In forensic_triage_frontend.js, modify openDownloadTab():

setTimeout(() => {
    downloadWindow.close();
}, 5000); // Change to 5 seconds
```

## Troubleshooting

### Popup Blocked

If browser blocks the popup:
- User will see an alert prompting them to allow popups
- Download link is still shown in the UI
- User can click the link manually

### Download Doesn't Start

Possible causes:
1. **Not logged into Velociraptor** - User must be logged in
2. **File not prepared** - Check backend logs
3. **Network issues** - Check Velociraptor server connectivity

### Tab Doesn't Close

This is normal behavior if:
- User clicked around in the tab (browser prevents auto-close)
- Browser security settings prevent it
- User can close manually - no problem

## Testing

Test the workflow:

```bash
# Terminal 1: Start your FastAPI server
python velociraptor_api.py

# Terminal 2: Test the endpoint
curl -X POST http://localhost:8800/api/forensic-triage/prepare-download \
  -H "Content-Type: application/json" \
  -d '{
    "client_id": "C.1dacb68f8d6a6c22",
    "flow_id": "F.D51EQTEQR09CO",
    "wait": false
  }'
```

## Production Considerations

1. **Authentication**: Add authentication to your API endpoints
2. **Rate Limiting**: Prevent abuse of prepare-download endpoint
3. **Error Handling**: Log all errors for debugging
4. **User Feedback**: Show clear messages during each step
5. **Browser Compatibility**: Test on Chrome, Firefox, Safari, Edge

## Example Implementation

See `Prepare_Download_test.py` for a working example of the prepare step.

## Support

For issues or questions:
1. Check Velociraptor server logs
2. Check browser console for JavaScript errors
3. Verify API endpoints are accessible
4. Test download URL manually in browser

## License

Same as parent project.
