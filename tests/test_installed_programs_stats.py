#!/usr/bin/env python3
"""
Test script to trigger Installed Programs statistics display on terminal
"""
import requests
import json
import sys

API_BASE_URL = "http://localhost:8000"

def test_load_results():
    """Test loading existing triage results to trigger stats display"""
    print("Testing: Loading existing triage results...")
    print("This should trigger statistics display on the API server terminal\n")

    # First, get list of analyzed clients
    try:
        response = requests.get(f"{API_BASE_URL}/api/triage/clients")
        if response.status_code == 200:
            data = response.json()
            clients = data.get('clients', [])

            if not clients:
                print("❌ No analyzed clients found")
                print("   Please run an analysis with 'windows_sys_programs' tool first")
                return

            print(f"✅ Found {len(clients)} analyzed clients:")
            for client in clients[:5]:  # Show first 5
                print(f"   - {client}")

            # Load results for first client
            first_client = clients[0]
            print(f"\n📥 Loading results for: {first_client}")
            print(f"   Check the API server terminal for statistics display...")

            result_response = requests.get(f"{API_BASE_URL}/api/triage/results/{first_client}")
            if result_response.status_code == 200:
                result_data = result_response.json()

                # Check if windows_sys_programs exists
                if 'data' in result_data and 'windows_sys_programs' in result_data['data']:
                    print(f"\n✅ Successfully loaded results with windows_sys_programs")
                    print(f"   Statistics should now be displayed on the API server terminal!")
                else:
                    print(f"\n⚠️  Results loaded but no windows_sys_programs data found")
                    print(f"   Available keys: {list(result_data.get('data', {}).keys())}")
            else:
                print(f"\n❌ Failed to load results: {result_response.status_code}")

        else:
            print(f"❌ Failed to get clients: {response.status_code}")

    except requests.exceptions.ConnectionError:
        print("❌ Cannot connect to API server at", API_BASE_URL)
        print("   Make sure the API server is running")
    except Exception as e:
        print(f"❌ Error: {e}")

if __name__ == "__main__":
    print("="*60)
    print("Installed Programs Statistics Test")
    print("="*60)
    print()
    test_load_results()
    print()
    print("="*60)
    print("Note: Check the terminal where velociraptor_api.py is running")
    print("      to see the statistics output")
    print("="*60)
