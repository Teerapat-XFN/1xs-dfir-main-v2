#!/bin/bash
# Setup script for Forensic Triage Progress Tracking Integration

echo "======================================================================"
echo "Forensic Triage Progress Tracking - Setup Script"
echo "======================================================================"
echo ""

# Change to project directory
cd "$(dirname "$0")"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Step 1: Check if files exist
echo "Step 1: Checking files..."

if [ -f "src/components/ForensicTriageProgress.jsx" ]; then
    echo -e "${GREEN}✓${NC} ForensicTriageProgress.jsx exists"
else
    echo -e "${RED}✗${NC} ForensicTriageProgress.jsx NOT found"
    echo "   Please ensure the file is created in src/components/"
    exit 1
fi

if [ -f "src/components/ForensicTriageProgress.css" ]; then
    echo -e "${GREEN}✓${NC} ForensicTriageProgress.css exists"
else
    echo -e "${RED}✗${NC} ForensicTriageProgress.css NOT found"
    exit 1
fi

echo ""

# Step 2: Check backend files
echo "Step 2: Checking backend files..."

if [ -f "velociraptor_agent/Forensic_Triage_Progress.py" ]; then
    echo -e "${GREEN}✓${NC} Forensic_Triage_Progress.py exists"
else
    echo -e "${RED}✗${NC} Forensic_Triage_Progress.py NOT found"
    exit 1
fi

if [ -f "velociraptor_agent/forensic_triage_progress_api.py" ]; then
    echo -e "${GREEN}✓${NC} forensic_triage_progress_api.py exists"
else
    echo -e "${RED}✗${NC} forensic_triage_progress_api.py NOT found"
    exit 1
fi

echo ""

# Step 3: Check Python dependencies
echo "Step 3: Checking Python dependencies..."

PYTHON="/Users/arsene/code/velociraptor/env312/bin/python"

if [ ! -f "$PYTHON" ]; then
    echo -e "${RED}✗${NC} Python virtualenv not found"
    echo "   Expected: $PYTHON"
    exit 1
fi

echo -e "${GREEN}✓${NC} Python virtualenv found"

# Check for required packages
if $PYTHON -c "import fastapi, uvicorn, pydantic" 2>/dev/null; then
    echo -e "${GREEN}✓${NC} Python packages installed (fastapi, uvicorn, pydantic)"
else
    echo -e "${RED}✗${NC} Required Python packages not installed"
    echo "   Run: pip install fastapi uvicorn pydantic"
    exit 1
fi

echo ""

# Step 4: Test standalone progress bar
echo "Step 4: Opening standalone test..."
echo ""
echo -e "${YELLOW}Opening test_progress_standalone.html in browser...${NC}"
echo "   This will test the progress bar UI without needing the backend"
echo ""

if [ -f "velociraptor_agent/test_progress_standalone.html" ]; then
    open "velociraptor_agent/test_progress_standalone.html"
    echo -e "${GREEN}✓${NC} Test file opened"
else
    echo -e "${YELLOW}⚠${NC} Test file not found (optional)"
fi

echo ""

# Step 5: Instructions for integration
echo "======================================================================"
echo -e "${GREEN}Setup Check Complete!${NC}"
echo "======================================================================"
echo ""
echo "Next Steps:"
echo ""
echo "1. ${YELLOW}Backend Integration:${NC}"
echo "   Add progress API router to your FastAPI app:"
echo ""
echo "   # In velociraptor_api.py (or main API file)"
echo "   from velociraptor_agent.forensic_triage_progress_api import router as progress_router"
echo "   app.include_router(progress_router)"
echo ""
echo "2. ${YELLOW}Frontend Integration:${NC}"
echo "   Follow instructions in:"
echo "   📄 FORENSIC_TRIAGE_PROGRESS_INTEGRATION_GUIDE.md"
echo "   📄 TriageAnalysis_Integration_Example.jsx"
echo ""
echo "3. ${YELLOW}Start Backend API:${NC}"
echo "   cd velociraptor_agent"
echo "   ./start_progress_api.sh"
echo "   (or manually run the python script)"
echo ""
echo "4. ${YELLOW}Test on Web UI:${NC}"
echo "   - Go to Forensic > Triage > Analysis"
echo "   - Select Forensic Triage Collection tool"
echo "   - Click Analyze"
echo "   - Progress bar should appear!"
echo ""
echo "======================================================================"
echo ""
echo "For detailed instructions, see:"
echo "📖 FORENSIC_TRIAGE_PROGRESS_INTEGRATION_GUIDE.md"
echo ""
echo "Good luck! 🚀"
echo ""
