#!/usr/bin/env python3
"""
Windows Event Log Timeline Analyzer
Collects Windows Event Logs and creates timeline visualizations based on EventTime
"""

import asyncio
import json
import sys
from datetime import datetime
from collections import defaultdict
from typing import List, Dict, Any
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import plotly.express as px

# Import MCP client for Velociraptor
try:
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
except ImportError:
    print("Error: mcp package not found. Install with: pip install mcp")
    sys.exit(1)


class EventLogTimelineAnalyzer:
    """Analyze Windows Event Logs and create timeline visualizations"""

    def __init__(self):
        self.session = None
        self.events = []
        self.timeline_data = defaultdict(list)

    async def connect_to_mcp(self, server_script: str = "mcp_velociraptor_bridge.py"):
        """Connect to Velociraptor MCP server"""
        server_params = StdioServerParameters(
            command="python",
            args=[server_script],
            env=None
        )

        stdio_transport = await stdio_client(server_params)
        self.stdio, self.write = stdio_transport
        self.session = ClientSession(self.stdio, self.write)
        await self.session.__aenter__()

        print("✓ Connected to Velociraptor MCP server")

    async def disconnect(self):
        """Disconnect from MCP server"""
        if self.session:
            await self.session.__aexit__(None, None, None)
            print("✓ Disconnected from MCP server")

    async def collect_event_logs(self, client_id: str, artifact_name: str, **params) -> List[Dict]:
        """
        Collect Windows Event Logs using specified artifact

        Args:
            client_id: Velociraptor client ID
            artifact_name: Name of the artifact to collect (e.g., 'windows_eventlogs_cleared')
            **params: Additional parameters for the artifact

        Returns:
            List of event log entries
        """
        print(f"📊 Collecting event logs using artifact: {artifact_name}")

        try:
            # Call the MCP tool
            result = await self.session.call_tool(artifact_name, {
                "client_id": client_id,
                **params
            })

            # Parse result
            if result and result.content:
                content = result.content[0].text
                events = json.loads(content) if isinstance(content, str) else content

                print(f"✓ Collected {len(events)} event log entries")
                return events
            else:
                print("⚠ No events returned")
                return []

        except Exception as e:
            print(f"❌ Error collecting event logs: {e}")
            return []

    def parse_event_time(self, event: Dict) -> datetime:
        """
        Parse EventTime from event log entry

        Args:
            event: Event log dictionary

        Returns:
            Parsed datetime object
        """
        # Try different field names for timestamp
        time_fields = ['EventTime', 'TimeCreated', 'Timestamp', 'LogonTime',
                      'LastRunTime', 'CreationTime', 'ModifiedTime']

        for field in time_fields:
            if field in event:
                try:
                    time_str = event[field]
                    # Handle different datetime formats
                    for fmt in [
                        '%Y-%m-%dT%H:%M:%SZ',
                        '%Y-%m-%d %H:%M:%S',
                        '%Y-%m-%dT%H:%M:%S.%fZ',
                        '%Y-%m-%dT%H:%M:%S',
                    ]:
                        try:
                            return datetime.strptime(time_str, fmt)
                        except ValueError:
                            continue

                    # Try ISO format parsing
                    return datetime.fromisoformat(time_str.replace('Z', '+00:00'))
                except Exception:
                    continue

        # Default to current time if no valid timestamp found
        return datetime.now()

    def categorize_event(self, event: Dict, artifact_type: str) -> str:
        """
        Categorize event based on artifact type and event properties

        Args:
            event: Event log dictionary
            artifact_type: Type of artifact collected

        Returns:
            Event category string
        """
        category_map = {
            'windows_eventlogs_cleared': 'Log Clearing',
            'windows_eventlogs_rdp_auth': 'RDP Authentication',
            'windows_eventlogs_powershell_scriptblock': 'PowerShell Execution',
            'windows_eventlogs_powershell_module': 'PowerShell Module',
            'windows_eventlogs_scheduled_tasks': 'Scheduled Task',
            'windows_eventlogs_kerberoasting': 'Kerberos Attack',
            'windows_eventlogs_explicit_logon': 'Explicit Logon',
            'windows_eventlogs_modifications': 'Log Modification',
        }

        return category_map.get(artifact_type, 'Other Event')

    def build_timeline_data(self, events: List[Dict], artifact_type: str):
        """
        Build timeline data structure from events

        Args:
            events: List of event log entries
            artifact_type: Type of artifact collected
        """
        for event in events:
            event_time = self.parse_event_time(event)
            category = self.categorize_event(event, artifact_type)

            # Extract key information
            event_data = {
                'timestamp': event_time,
                'category': category,
                'event_id': event.get('EventID', event.get('Id', 'N/A')),
                'message': event.get('Message', event.get('Description', '')),
                'computer': event.get('Computer', event.get('System', {}).get('Computer', 'Unknown')),
                'user': event.get('User', event.get('UserData', {}).get('User', 'N/A')),
                'channel': event.get('Channel', 'Unknown'),
                'raw_event': event
            }

            self.timeline_data[category].append(event_data)
            self.events.append(event_data)

    def create_timeline_visualization(self, output_file: str = 'event_timeline.html'):
        """
        Create interactive timeline visualization using Plotly

        Args:
            output_file: Output HTML file path
        """
        if not self.events:
            print("⚠ No events to visualize")
            return

        print(f"📈 Creating timeline visualization with {len(self.events)} events...")

        # Sort events by timestamp
        sorted_events = sorted(self.events, key=lambda x: x['timestamp'])

        # Create figure with subplots
        fig = make_subplots(
            rows=2, cols=1,
            row_heights=[0.7, 0.3],
            subplot_titles=('Event Timeline', 'Event Category Distribution'),
            specs=[[{"type": "scatter"}], [{"type": "bar"}]]
        )

        # Color mapping for categories
        category_colors = {
            'Log Clearing': '#FF6B6B',
            'RDP Authentication': '#4ECDC4',
            'PowerShell Execution': '#FFE66D',
            'PowerShell Module': '#FFA07A',
            'Scheduled Task': '#98D8C8',
            'Kerberos Attack': '#FF1744',
            'Explicit Logon': '#00E676',
            'Log Modification': '#FF9800',
            'Other Event': '#9E9E9E'
        }

        # Add scatter plot for timeline
        for category in self.timeline_data.keys():
            category_events = [e for e in sorted_events if e['category'] == category]

            timestamps = [e['timestamp'] for e in category_events]
            y_values = [category] * len(category_events)

            hover_text = [
                f"<b>{e['category']}</b><br>" +
                f"Time: {e['timestamp'].strftime('%Y-%m-%d %H:%M:%S')}<br>" +
                f"Event ID: {e['event_id']}<br>" +
                f"Computer: {e['computer']}<br>" +
                f"User: {e['user']}<br>" +
                f"Channel: {e['channel']}<br>" +
                f"Message: {e['message'][:100]}..."
                for e in category_events
            ]

            fig.add_trace(
                go.Scatter(
                    x=timestamps,
                    y=y_values,
                    mode='markers',
                    name=category,
                    marker=dict(
                        size=10,
                        color=category_colors.get(category, '#9E9E9E'),
                        line=dict(width=1, color='white')
                    ),
                    hovertext=hover_text,
                    hoverinfo='text'
                ),
                row=1, col=1
            )

        # Add bar chart for category distribution
        category_counts = defaultdict(int)
        for event in self.events:
            category_counts[event['category']] += 1

        categories = list(category_counts.keys())
        counts = list(category_counts.values())
        colors = [category_colors.get(cat, '#9E9E9E') for cat in categories]

        fig.add_trace(
            go.Bar(
                x=categories,
                y=counts,
                marker_color=colors,
                showlegend=False
            ),
            row=2, col=1
        )

        # Update layout
        fig.update_layout(
            title=dict(
                text='Windows Event Log Timeline Analysis',
                font=dict(size=20, color='#333')
            ),
            height=900,
            hovermode='closest',
            plot_bgcolor='#F5F5F5',
            paper_bgcolor='white',
            font=dict(family='Arial, sans-serif')
        )

        # Update x-axes
        fig.update_xaxes(title_text="Timestamp", row=1, col=1, showgrid=True, gridcolor='lightgray')
        fig.update_xaxes(title_text="Event Category", row=2, col=1)

        # Update y-axes
        fig.update_yaxes(title_text="Event Category", row=1, col=1, showgrid=True, gridcolor='lightgray')
        fig.update_yaxes(title_text="Count", row=2, col=1)

        # Save to HTML
        fig.write_html(output_file)
        print(f"✓ Timeline visualization saved to: {output_file}")

        # Generate summary statistics
        self._print_summary_statistics()

    def _print_summary_statistics(self):
        """Print summary statistics of analyzed events"""
        print("\n" + "="*60)
        print("EVENT LOG ANALYSIS SUMMARY")
        print("="*60)

        print(f"\nTotal Events: {len(self.events)}")

        print("\nEvents by Category:")
        category_counts = defaultdict(int)
        for event in self.events:
            category_counts[event['category']] += 1

        for category, count in sorted(category_counts.items(), key=lambda x: x[1], reverse=True):
            print(f"  {category}: {count}")

        if self.events:
            timestamps = [e['timestamp'] for e in self.events]
            print(f"\nTime Range:")
            print(f"  Earliest: {min(timestamps).strftime('%Y-%m-%d %H:%M:%S')}")
            print(f"  Latest: {max(timestamps).strftime('%Y-%m-%d %H:%M:%S')}")

        print("\n" + "="*60)

    def export_json_timeline(self, output_file: str = 'event_timeline.json'):
        """
        Export timeline data to JSON format

        Args:
            output_file: Output JSON file path
        """
        if not self.events:
            print("⚠ No events to export")
            return

        # Convert datetime to string for JSON serialization
        export_data = []
        for event in sorted(self.events, key=lambda x: x['timestamp']):
            event_copy = event.copy()
            event_copy['timestamp'] = event_copy['timestamp'].isoformat()
            export_data.append(event_copy)

        with open(output_file, 'w', encoding='utf-8') as f:
            json.dump(export_data, f, indent=2, ensure_ascii=False)

        print(f"✓ Timeline data exported to: {output_file}")


async def main():
    """Main execution function"""

    # Configuration
    CLIENT_ID = "C.d08ff69ae98dc0c2"  # Replace with your client ID

    # Available Event Log Artifacts
    event_artifacts = [
        'windows_eventlogs_cleared',
        'windows_eventlogs_rdp_auth',
        'windows_eventlogs_powershell_scriptblock',
        'windows_eventlogs_powershell_module',
        'windows_eventlogs_scheduled_tasks',
        'windows_eventlogs_explicit_logon',
        'windows_eventlogs_modifications',
    ]

    analyzer = EventLogTimelineAnalyzer()

    try:
        # Connect to MCP server
        await analyzer.connect_to_mcp(
            "/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/mcp_velociraptor_bridge.py"
        )

        # Collect events from multiple artifacts
        print("\n🔍 Starting Windows Event Log collection...")

        for artifact in event_artifacts:
            print(f"\n--- Collecting {artifact} ---")
            events = await analyzer.collect_event_logs(
                client_id=CLIENT_ID,
                artifact_name=artifact,
                Fields="*"
            )

            if events:
                analyzer.build_timeline_data(events, artifact)

        # Create visualizations
        if analyzer.events:
            analyzer.create_timeline_visualization('windows_event_timeline.html')
            analyzer.export_json_timeline('windows_event_timeline.json')
        else:
            print("\n⚠ No events collected. Check client ID and artifact availability.")

    except Exception as e:
        print(f"\n❌ Error: {e}")
        import traceback
        traceback.print_exc()
    finally:
        # Disconnect
        await analyzer.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
