# -*- coding: utf-8 -*-
"""
Download files from Velociraptor using the HTTP API endpoint
This is more reliable for large files than gRPC
"""
import requests
import urllib3
import yaml

# Disable SSL warnings for self-signed certs
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Load config
config_path = "/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml"
with open(config_path, 'r') as f:
    config = yaml.safe_load(f)

def download_vfs_file_http(vfs_path, output_path):
    """
    Download file from Velociraptor VFS using HTTP API

    Args:
        vfs_path: VFS path like "fs:/downloads/C.xxx/F.xxx/file.zip"
        output_path: Local path to save the file
    """

    # Parse VFS path to components
    # fs:/downloads/C.xxx/F.xxx/file.zip -> ["downloads", "C.xxx", "F.xxx", "file.zip"]
    path_parts = vfs_path.replace("fs:/", "").replace("fs:", "").split("/")

    # Get API connection info
    api_url = config['api_connection_string']  # e.g., "43.209.30.33:8001"

    # Build the download URL
    # Format: https://server/api/v1/DownloadVFSFile?fs_components=...&org_id=root
    base_url = f"https://{api_url}"

    # Build fs_components query params
    fs_params = "&".join([f"fs_components={part}" for part in path_parts])

    download_url = f"{base_url}/api/v1/DownloadVFSFile?{fs_params}&org_id=root"

    print(f"Download URL: {download_url}")
    print(f"Downloading to: {output_path}")

    try:
        # Make the HTTP request with SSL client cert auth
        # We need to create a temp cert file for requests library
        import tempfile
        import os

        # Create temp files for cert and key
        with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix='.pem') as cert_file:
            cert_file.write(config['client_cert'])
            cert_file.write('\n')
            cert_file.write(config['client_private_key'])
            cert_path = cert_file.name

        with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix='.pem') as ca_file:
            ca_file.write(config['ca_certificate'])
            ca_path = ca_file.name

        try:
            # Make the request
            # Try without client cert first (server might use different auth)
            print("Sending HTTP request (attempting without client cert)...")
            try:
                response = requests.get(
                    download_url,
                    verify=False,     # Disable SSL verification
                    stream=True,
                    timeout=300
                )
            except:
                # If that fails, try with client cert
                print("Retrying with client certificate...")
                response = requests.get(
                    download_url,
                    cert=cert_path,
                    verify=False,
                    stream=True,
                    timeout=300
                )

            response.raise_for_status()

            # Download with progress
            total_size = int(response.headers.get('content-length', 0))
            print(f"File size: {total_size:,} bytes ({total_size / (1024*1024):.2f} MB)")

            downloaded = 0
            chunk_size = 8192

            with open(output_path, 'wb') as f:
                for chunk in response.iter_content(chunk_size=chunk_size):
                    if chunk:
                        f.write(chunk)
                        downloaded += len(chunk)

                        # Show progress every MB
                        if downloaded % (1024 * 1024) < chunk_size:
                            if total_size > 0:
                                progress = (downloaded / total_size) * 100
                                print(f"Progress: {downloaded:,} / {total_size:,} bytes ({progress:.1f}%)")
                            else:
                                print(f"Downloaded: {downloaded:,} bytes")

            print(f"\nSuccess! Downloaded {downloaded:,} bytes")
            print(f"Saved to: {output_path}")
            return True

        finally:
            # Clean up temp files
            try:
                os.unlink(cert_path)
                os.unlink(ca_path)
            except:
                pass

    except requests.exceptions.RequestException as e:
        print(f"HTTP Error: {e}")
        return False
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()
        return False


if __name__ == "__main__":
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_flow_download.zip"

    download_vfs_file_http(VFS_PATH, OUTPUT_PATH)
