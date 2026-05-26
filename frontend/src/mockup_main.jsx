import React from 'react'
import ReactDOM from 'react-dom/client'
import CoPilotMockup from './components/CoPilotMockup/CoPilotMockup.jsx'

// Import Font Awesome for icons
// Removed local import, using CDN in HTML instead

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <div className="copilot-mockup-wrapper">
            <CoPilotMockup />
        </div>
    </React.StrictMode>,
)
