import requests
import json

# ทดสอบ API
def test_analyze():
    url = "http://localhost:8001/api/triage/analyze"
    
    payload = {
        "client_id": "C.1dacb68f8d6a6c22",
        "tools": ["pslist"]
    }
    
    print("Testing API...")
    print(f"URL: {url}")
    print(f"Payload: {json.dumps(payload, indent=2)}")
    
    try:
        response = requests.post(url, json=payload, timeout=600)  # 10 minutes timeout
        print(f"Response status: {response.status_code}")
        print(f"Response headers: {dict(response.headers)}")
        
        if response.status_code == 200:
            data = response.json()
            print("Success!")
            print(f"Response data keys: {list(data.keys())}")
            if 'data' in data:
                print(f"Analysis data keys: {list(data['data'].keys()) if isinstance(data['data'], dict) else 'Not a dict'}")
                if 'ai_analysis' in data['data']:
                    print("AI Analysis found!")
                    print(f"AI Analysis keys: {list(data['data']['ai_analysis'].keys())}")
                else:
                    print("No AI Analysis in response")
        else:
            print(f"Error: {response.text}")
            
    except requests.exceptions.Timeout:
        print("Request timeout")
    except requests.exceptions.ConnectionError:
        print("Connection error - make sure backend is running")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    test_analyze() 