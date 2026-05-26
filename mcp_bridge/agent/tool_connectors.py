# tool_connectors.py
import requests
import json
import os
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env file
env_path = Path(__file__).parent.parent / '.env'
load_dotenv(dotenv_path=env_path)

VOLATILITY_MCP_URL = os.getenv('VOLATILITY_MCP_URL', 'http://localhost:8080')
VELOCIRAPTOR_MCP_URL = os.getenv('VELOCIRAPTOR_MCP_URL', 'http://localhost:8001')

def run_volatility_command(target: str, plugin: str, params: dict = {}):
    # ... (โค้ดเหมือนเดิม) ...
    url = f"{VOLATILITY_MCP_URL}/vol"
    payload = {"machine": target, "plugin": plugin, "options": params}
    print(f"INFO: Volatility Connector กำลังส่งคำสั่ง: {payload}")
    try:
        response = requests.post(url, json=payload)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        return {"error": str(e)}


def run_velociraptor_command(target: str, artifact: str, params: dict = {}):
    # ... (โค้ดเหมือนเดิม) ...
    url = f"{VELOCIRAPTOR_MCP_URL}/hunt"
    payload = {"machine": target, "artifact": artifact, "args": params}
    print(f"INFO: Velociraptor Connector กำลังส่งคำสั่ง: {payload}")
    try:
        response = requests.post(url, json=payload)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        return {"error": str(e)}