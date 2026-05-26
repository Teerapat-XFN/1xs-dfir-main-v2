#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Case Manager Module
จัดการ DFIR cases, clients, tool results, และ timeline
รองรับ RAG และ Knowledge Graph ในอนาคต
"""

import sqlite3
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Any, Optional, Tuple
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class CaseManager:
    """
    จัดการ DFIR Cases และข้อมูลที่เกี่ยวข้อง
    """

    def __init__(self, db_path: str = "database/cases.db"):
        """
        Initialize CaseManager

        Args:
            db_path: Path to SQLite database file
        """
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_database()

    def _init_database(self):
        """Initialize database with schema"""
        schema_path = Path(__file__).parent.parent.parent.parent / "database" / "schema.sql"

        if not schema_path.exists():
            logger.error(f"Schema file not found: {schema_path}")
            return

        with sqlite3.connect(self.db_path) as conn:
            with open(schema_path, 'r', encoding='utf-8') as f:
                schema_sql = f.read()
                conn.executescript(schema_sql)
            conn.commit()

        logger.info(f"Database initialized: {self.db_path}")

    def _get_connection(self) -> sqlite3.Connection:
        """Get database connection with row factory"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    # ========================================================================
    # CASE MANAGEMENT
    # ========================================================================

    def create_case(
        self,
        case_name: str,
        description: str = "",
        priority: str = "medium",
        tags: List[str] = None
    ) -> str:
        """
        Create a new case

        Args:
            case_name: Name of the case
            description: Case description
            priority: Priority level (low, medium, high, critical)
            tags: List of tags

        Returns:
            case_id: UUID of created case
        """
        case_id = str(uuid.uuid4())
        tags_json = json.dumps(tags) if tags else None

        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO cases (case_id, case_name, description, priority, tags)
                VALUES (?, ?, ?, ?, ?)
                """,
                (case_id, case_name, description, priority, tags_json)
            )
            conn.commit()

        logger.info(f"Created case: {case_id} - {case_name}")
        return case_id

    def get_all_cases(self, status: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Get all cases

        Args:
            status: Filter by status (active, closed, archived)

        Returns:
            List of case dictionaries with summary info
        """
        with self._get_connection() as conn:
            if status:
                cursor = conn.execute(
                    "SELECT * FROM v_case_summary WHERE status = ? ORDER BY modified_at DESC",
                    (status,)
                )
            else:
                cursor = conn.execute("SELECT * FROM v_case_summary ORDER BY modified_at DESC")

            cases = []
            for row in cursor.fetchall():
                case = dict(row)
                # Parse JSON fields
                if case.get('tags'):
                    case['tags'] = json.loads(case['tags'])
                cases.append(case)

            return cases

    def get_case(self, case_id: str) -> Optional[Dict[str, Any]]:
        """
        Get case details

        Args:
            case_id: Case UUID

        Returns:
            Case dictionary with all details
        """
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT * FROM cases WHERE case_id = ?",
                (case_id,)
            )
            row = cursor.fetchone()

            if not row:
                return None

            case = dict(row)

            # Parse JSON fields
            if case.get('tags'):
                case['tags'] = json.loads(case['tags'])
            if case.get('metadata'):
                case['metadata'] = json.loads(case['metadata'])

            # Get associated clients
            case['clients'] = self.get_case_clients(case_id)

            # Get tool results summary
            cursor = conn.execute(
                """
                SELECT tool_name, COUNT(*) as count
                FROM tool_results
                WHERE case_id = ?
                GROUP BY tool_name
                """,
                (case_id,)
            )
            case['tool_results_summary'] = [dict(row) for row in cursor.fetchall()]

            # Get timeline event count
            cursor = conn.execute(
                "SELECT COUNT(*) as count FROM timeline_events WHERE case_id = ?",
                (case_id,)
            )
            case['timeline_event_count'] = cursor.fetchone()['count']

            return case

    def update_case(
        self,
        case_id: str,
        case_name: Optional[str] = None,
        description: Optional[str] = None,
        status: Optional[str] = None,
        priority: Optional[str] = None,
        tags: Optional[List[str]] = None
    ) -> bool:
        """
        Update case information

        Args:
            case_id: Case UUID
            case_name: New case name
            description: New description
            status: New status
            priority: New priority
            tags: New tags list

        Returns:
            True if successful
        """
        updates = []
        params = []

        if case_name is not None:
            updates.append("case_name = ?")
            params.append(case_name)

        if description is not None:
            updates.append("description = ?")
            params.append(description)

        if status is not None:
            updates.append("status = ?")
            params.append(status)
            if status == 'closed':
                updates.append("closed_at = CURRENT_TIMESTAMP")

        if priority is not None:
            updates.append("priority = ?")
            params.append(priority)

        if tags is not None:
            updates.append("tags = ?")
            params.append(json.dumps(tags))

        if not updates:
            return False

        params.append(case_id)

        with self._get_connection() as conn:
            conn.execute(
                f"UPDATE cases SET {', '.join(updates)} WHERE case_id = ?",
                params
            )
            conn.commit()

        logger.info(f"Updated case: {case_id}")
        return True

    def delete_case(self, case_id: str) -> bool:
        """
        Delete a case (cascade deletes all related data)

        Args:
            case_id: Case UUID

        Returns:
            True if successful
        """
        with self._get_connection() as conn:
            conn.execute("DELETE FROM cases WHERE case_id = ?", (case_id,))
            conn.commit()

        logger.info(f"Deleted case: {case_id}")
        return True

    # ========================================================================
    # CLIENT MANAGEMENT
    # ========================================================================

    def add_client_to_case(
        self,
        case_id: str,
        client_id: str,
        client_name: str = "",
        client_info: Dict[str, Any] = None,
        tools_selected: List[str] = None
    ) -> int:
        """
        Add a client to a case

        Args:
            case_id: Case UUID
            client_id: Velociraptor client ID
            client_name: Client hostname/name
            client_info: Dict with OS, IP, etc.
            tools_selected: List of tool names to analyze

        Returns:
            Row ID of created case_client
        """
        client_info_json = json.dumps(client_info) if client_info else None
        tools_json = json.dumps(tools_selected) if tools_selected else None

        with self._get_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO case_clients (case_id, client_id, client_name, client_info, tools_selected)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(case_id, client_id) DO UPDATE SET
                    client_name = excluded.client_name,
                    client_info = excluded.client_info,
                    tools_selected = excluded.tools_selected
                """,
                (case_id, client_id, client_name, client_info_json, tools_json)
            )
            conn.commit()
            return cursor.lastrowid

    def get_case_clients(self, case_id: str) -> List[Dict[str, Any]]:
        """
        Get all clients in a case

        Args:
            case_id: Case UUID

        Returns:
            List of client dictionaries
        """
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT * FROM case_clients WHERE case_id = ? ORDER BY added_at",
                (case_id,)
            )

            clients = []
            for row in cursor.fetchall():
                client = dict(row)
                # Parse JSON fields
                if client.get('client_info'):
                    client['client_info'] = json.loads(client['client_info'])
                if client.get('tools_selected'):
                    client['tools_selected'] = json.loads(client['tools_selected'])
                clients.append(client)

            return clients

    # ========================================================================
    # TOOL RESULTS MANAGEMENT
    # ========================================================================

    def add_tool_result(
        self,
        case_id: str,
        client_id: str,
        tool_name: str,
        results: Any,
        parameters: Dict[str, Any] = None,
        summary: str = ""
    ) -> int:
        """
        Add tool analysis results to a case

        Args:
            case_id: Case UUID
            client_id: Velociraptor client ID
            tool_name: Tool name
            results: Tool results (will be JSON serialized)
            parameters: Tool parameters used
            summary: Summary text

        Returns:
            Row ID of created tool_result
        """
        results_json = json.dumps(results) if not isinstance(results, str) else results
        params_json = json.dumps(parameters) if parameters else None

        # Count rows if results is a list
        row_count = len(results) if isinstance(results, list) else 1

        with self._get_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO tool_results
                (case_id, client_id, tool_name, results_json, parameters, results_summary, row_count)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (case_id, client_id, tool_name, results_json, params_json, summary, row_count)
            )
            conn.commit()
            result_id = cursor.lastrowid

        logger.info(f"Added tool result: {tool_name} for client {client_id} in case {case_id}")
        return result_id

    def get_tool_results(
        self,
        case_id: str,
        client_id: Optional[str] = None,
        tool_name: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Get tool results for a case

        Args:
            case_id: Case UUID
            client_id: Optional filter by client
            tool_name: Optional filter by tool

        Returns:
            List of tool result dictionaries
        """
        query = "SELECT * FROM tool_results WHERE case_id = ?"
        params = [case_id]

        if client_id:
            query += " AND client_id = ?"
            params.append(client_id)

        if tool_name:
            query += " AND tool_name = ?"
            params.append(tool_name)

        query += " ORDER BY executed_at DESC"

        with self._get_connection() as conn:
            cursor = conn.execute(query, params)

            results = []
            for row in cursor.fetchall():
                result = dict(row)
                # Parse JSON fields
                if result.get('results_json'):
                    try:
                        result['results'] = json.loads(result['results_json'])
                    except:
                        result['results'] = result['results_json']
                if result.get('parameters'):
                    result['parameters'] = json.loads(result['parameters'])
                results.append(result)

            return results

    # ========================================================================
    # TIMELINE MANAGEMENT
    # ========================================================================

    def add_timeline_events(
        self,
        case_id: str,
        events: List[Dict[str, Any]]
    ) -> int:
        """
        Bulk add timeline events to a case

        Args:
            case_id: Case UUID
            events: List of event dictionaries

        Returns:
            Number of events added
        """
        with self._get_connection() as conn:
            for event in events:
                details_json = json.dumps(event.get('details', {}))
                tags_json = json.dumps(event.get('tags', []))

                conn.execute(
                    """
                    INSERT INTO timeline_events
                    (case_id, client_id, tool_name, event_timestamp, event_timestamp_unix,
                     event_type, priority, title, description, details, icon, tags)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        case_id,
                        event.get('client_id'),
                        event.get('tool_name'),
                        event.get('timestamp'),
                        event.get('timestamp_unix'),
                        event.get('event_type'),
                        event.get('priority', 'medium'),
                        event.get('title'),
                        event.get('description'),
                        details_json,
                        event.get('icon'),
                        tags_json
                    )
                )
            conn.commit()

        logger.info(f"Added {len(events)} timeline events to case {case_id}")
        return len(events)

    def get_timeline(
        self,
        case_id: str,
        client_id: Optional[str] = None,
        event_type: Optional[str] = None,
        start_time: Optional[str] = None,
        end_time: Optional[str] = None,
        limit: int = 1000
    ) -> List[Dict[str, Any]]:
        """
        Get timeline events for a case

        Args:
            case_id: Case UUID
            client_id: Optional filter by client
            event_type: Optional filter by event type
            start_time: Optional filter by start timestamp
            end_time: Optional filter by end timestamp
            limit: Maximum number of events to return

        Returns:
            List of timeline event dictionaries
        """
        query = "SELECT * FROM v_timeline_enriched WHERE case_id = ?"
        params = [case_id]

        if client_id:
            query += " AND client_id = ?"
            params.append(client_id)

        if event_type:
            query += " AND event_type = ?"
            params.append(event_type)

        if start_time:
            query += " AND event_timestamp >= ?"
            params.append(start_time)

        if end_time:
            query += " AND event_timestamp <= ?"
            params.append(end_time)

        query += " ORDER BY event_timestamp DESC LIMIT ?"
        params.append(limit)

        with self._get_connection() as conn:
            cursor = conn.execute(query, params)

            events = []
            for row in cursor.fetchall():
                event = dict(row)
                # Parse JSON fields
                if event.get('details'):
                    event['details'] = json.loads(event['details'])
                if event.get('tags'):
                    event['tags'] = json.loads(event['tags'])
                if event.get('client_info'):
                    event['client_info'] = json.loads(event['client_info'])
                events.append(event)

            return events

    # ========================================================================
    # NOTES MANAGEMENT
    # ========================================================================

    def add_note(
        self,
        case_id: str,
        note_text: str,
        author: str = "",
        note_type: str = "general"
    ) -> int:
        """
        Add a note to a case

        Args:
            case_id: Case UUID
            note_text: Note content
            author: Note author
            note_type: Type of note (general, observation, hypothesis, conclusion)

        Returns:
            Row ID of created note
        """
        with self._get_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO case_notes (case_id, note_text, author, note_type)
                VALUES (?, ?, ?, ?)
                """,
                (case_id, note_text, author, note_type)
            )
            conn.commit()
            return cursor.lastrowid

    def get_notes(self, case_id: str) -> List[Dict[str, Any]]:
        """
        Get all notes for a case

        Args:
            case_id: Case UUID

        Returns:
            List of note dictionaries
        """
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT * FROM case_notes WHERE case_id = ? ORDER BY created_at DESC",
                (case_id,)
            )
            return [dict(row) for row in cursor.fetchall()]

    # ========================================================================
    # STATISTICS
    # ========================================================================

    def get_case_statistics(self, case_id: str) -> Dict[str, Any]:
        """
        Get statistics for a case

        Args:
            case_id: Case UUID

        Returns:
            Dictionary with various statistics
        """
        with self._get_connection() as conn:
            stats = {}

            # Client count
            cursor = conn.execute(
                "SELECT COUNT(*) as count FROM case_clients WHERE case_id = ?",
                (case_id,)
            )
            stats['client_count'] = cursor.fetchone()['count']

            # Tool result count
            cursor = conn.execute(
                "SELECT COUNT(*) as count FROM tool_results WHERE case_id = ?",
                (case_id,)
            )
            stats['tool_result_count'] = cursor.fetchone()['count']

            # Timeline event count
            cursor = conn.execute(
                "SELECT COUNT(*) as count FROM timeline_events WHERE case_id = ?",
                (case_id,)
            )
            stats['timeline_event_count'] = cursor.fetchone()['count']

            # Event type distribution
            cursor = conn.execute(
                """
                SELECT event_type, COUNT(*) as count
                FROM timeline_events
                WHERE case_id = ?
                GROUP BY event_type
                """,
                (case_id,)
            )
            stats['event_type_distribution'] = [dict(row) for row in cursor.fetchall()]

            # Priority distribution
            cursor = conn.execute(
                """
                SELECT priority, COUNT(*) as count
                FROM timeline_events
                WHERE case_id = ?
                GROUP BY priority
                """,
                (case_id,)
            )
            stats['priority_distribution'] = [dict(row) for row in cursor.fetchall()]

            return stats


# ============================================================================
# HELPER FUNCTIONS
# ============================================================================

def create_case_from_triage(
    case_name: str,
    client_id: str,
    client_name: str,
    triage_results: Dict[str, Any],
    description: str = ""
) -> str:
    """
    Convenience function to create a case from triage results

    Args:
        case_name: Name for the case
        client_id: Velociraptor client ID
        client_name: Client hostname
        triage_results: Full triage analysis results
        description: Case description

    Returns:
        case_id: UUID of created case
    """
    manager = CaseManager()

    # Create case
    case_id = manager.create_case(case_name, description)

    # Add client
    client_info = triage_results.get('client_info', {})
    tools_used = [tool for tool in triage_results.keys()
                  if tool not in ['client_info', 'timeline', 'ai_analysis']]

    manager.add_client_to_case(
        case_id, client_id, client_name,
        client_info=client_info,
        tools_selected=tools_used
    )

    # Add tool results
    for tool_name in tools_used:
        tool_data = triage_results.get(tool_name)
        if tool_data:
            manager.add_tool_result(
                case_id, client_id, tool_name, tool_data
            )

    # Add timeline
    if 'timeline' in triage_results:
        timeline_events = triage_results['timeline']
        if isinstance(timeline_events, dict) and 'events' in timeline_events:
            timeline_events = timeline_events['events']

        # Add client_id to each event
        for event in timeline_events:
            event['client_id'] = client_id

        manager.add_timeline_events(case_id, timeline_events)

    logger.info(f"Created case {case_id} from triage results")
    return case_id
