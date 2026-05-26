#!/usr/bin/env python3
"""
Test MCP tool directly
"""
import asyncio
from mcp.client.sse import sse_client
from mcp.client.session import ClientSession

async def test_generic_client_info():
    SSE_ENDPOINT = "http://localhost:8800/sse"
    client_id = "C.1dacb68f8d6a6c22"

    print(f"Connecting to MCP server at {SSE_ENDPOINT}...")

    try:
        async with sse_client(SSE_ENDPOINT) as (read, write):
            print("✅ Connected to SSE")
            async with ClientSession(read, write) as session:
                print("✅ Created session")
                await session.initialize()
                print("✅ Session initialized")

                # List available tools
                print("\n📋 Listing available tools...")
                tools_response = await session.list_tools()
                print(f"Available tools: {len(tools_response.tools)}")
                for tool in tools_response.tools:
                    print(f"  - {tool.name}: {tool.description[:80]}...")

                # Check if generic_client_info exists
                generic_tool = next((t for t in tools_response.tools if t.name == "generic_client_info"), None)
                if not generic_tool:
                    print("\n❌ generic_client_info tool NOT FOUND!")
                    return

                print(f"\n✅ Found generic_client_info tool")
                print(f"   Description: {generic_tool.description}")
                print(f"   Input schema: {generic_tool.inputSchema}")

                # Call the tool
                print(f"\n🔧 Calling generic_client_info with client_id: {client_id}")
                result = await session.call_tool("generic_client_info", {
                    "client_id": client_id,
                    "Fields": "*"
                })

                print(f"\n📦 Result received:")
                print(f"   Type: {type(result)}")
                print(f"   Has content: {hasattr(result, 'content')}")
                print(f"   Content: {result.content if hasattr(result, 'content') else 'N/A'}")
                print(f"   isError: {result.isError if hasattr(result, 'isError') else 'N/A'}")

                if hasattr(result, 'content') and result.content:
                    print(f"\n📋 Content items: {len(result.content)}")
                    for idx, item in enumerate(result.content):
                        print(f"   Item {idx + 1}:")
                        print(f"      Type: {type(item)}")
                        if hasattr(item, 'text'):
                            preview = item.text[:200] if len(item.text) > 200 else item.text
                            print(f"      Text: {preview}")
                else:
                    print("\n⚠️  No content in result")

    except Exception as e:
        print(f"\n❌ Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(test_generic_client_info())
