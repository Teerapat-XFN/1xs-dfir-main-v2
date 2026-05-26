# -*- coding: utf-8 -*-
# notebook_manager.py - Manage Velociraptor notebooks in SQLite database

import sqlite3
import json
import logging
from datetime import datetime
from typing import Optional, List, Dict, Any
from pathlib import Path

logger = logging.getLogger(__name__)

class NotebookManager:
    """Manager class for tracking Velociraptor notebooks in local database"""

    def __init__(self, db_path: str = "notebooks.db"):
        """Initialize notebook manager with SQLite database

        Args:
            db_path: Path to SQLite database file
        """
        self.db_path = db_path
        self._init_db()

    def _init_db(self):
        """Initialize database schema"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        # Create notebooks table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS notebooks (
                notebook_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                notebook_type TEXT,
                creator TEXT,
                public INTEGER DEFAULT 0,
                created_time INTEGER,
                modified_time INTEGER,
                collaborators TEXT,
                metadata TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Create index for faster queries
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_created_time
            ON notebooks(created_time DESC)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_creator
            ON notebooks(creator)
        """)

        conn.commit()
        conn.close()
        logger.info(f"Database initialized: {self.db_path}")

    def add_notebook(
        self,
        notebook_id: str,
        name: str,
        description: str = "",
        notebook_type: str = "global",
        creator: str = "api_user",
        public: bool = True,
        created_time: int = None,
        modified_time: int = None,
        collaborators: List[str] = None,
        metadata: Dict[str, Any] = None
    ) -> bool:
        """Add a new notebook to the database

        Args:
            notebook_id: Unique notebook identifier
            name: Notebook name
            description: Notebook description
            notebook_type: Type (global, collection, hunt, triage)
            creator: Creator username
            public: Whether notebook is public
            created_time: Unix timestamp of creation
            modified_time: Unix timestamp of last modification
            collaborators: List of collaborator usernames
            metadata: Additional metadata as dict

        Returns:
            True if successful, False otherwise
        """
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()

            # Prepare data
            created_time = created_time or int(datetime.now().timestamp())
            modified_time = modified_time or created_time
            collaborators_json = json.dumps(collaborators) if collaborators else "[]"
            metadata_json = json.dumps(metadata) if metadata else "{}"

            cursor.execute("""
                INSERT OR REPLACE INTO notebooks (
                    notebook_id, name, description, notebook_type, creator,
                    public, created_time, modified_time, collaborators, metadata,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            """, (
                notebook_id, name, description, notebook_type, creator,
                1 if public else 0, created_time, modified_time,
                collaborators_json, metadata_json
            ))

            conn.commit()
            conn.close()

            logger.info(f"Notebook added to database: {notebook_id} - {name}")
            return True

        except Exception as e:
            logger.error(f"Error adding notebook to database: {e}")
            return False

    def get_notebook(self, notebook_id: str) -> Optional[Dict[str, Any]]:
        """Get a notebook by ID

        Args:
            notebook_id: Notebook identifier

        Returns:
            Dictionary with notebook data or None if not found
        """
        try:
            conn = sqlite3.connect(self.db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            cursor.execute("""
                SELECT * FROM notebooks WHERE notebook_id = ?
            """, (notebook_id,))

            row = cursor.fetchone()
            conn.close()

            if row:
                notebook = dict(row)
                # Parse JSON fields
                notebook['collaborators'] = json.loads(notebook['collaborators'])
                notebook['metadata'] = json.loads(notebook['metadata'])
                notebook['public'] = bool(notebook['public'])
                return notebook

            return None

        except Exception as e:
            logger.error(f"Error getting notebook: {e}")
            return None

    def list_notebooks(
        self,
        creator: Optional[str] = None,
        notebook_type: Optional[str] = None,
        limit: int = 100,
        offset: int = 0
    ) -> List[Dict[str, Any]]:
        """List notebooks with optional filters

        Args:
            creator: Filter by creator username
            notebook_type: Filter by type
            limit: Maximum number of results
            offset: Offset for pagination

        Returns:
            List of notebook dictionaries
        """
        try:
            conn = sqlite3.connect(self.db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            # Build query
            query = "SELECT * FROM notebooks WHERE 1=1"
            params = []

            if creator:
                query += " AND creator = ?"
                params.append(creator)

            if notebook_type:
                query += " AND notebook_type = ?"
                params.append(notebook_type)

            query += " ORDER BY created_time DESC LIMIT ? OFFSET ?"
            params.extend([limit, offset])

            cursor.execute(query, params)
            rows = cursor.fetchall()
            conn.close()

            notebooks = []
            for row in rows:
                notebook = dict(row)
                # Parse JSON fields
                notebook['collaborators'] = json.loads(notebook['collaborators'])
                notebook['metadata'] = json.loads(notebook['metadata'])
                notebook['public'] = bool(notebook['public'])
                notebooks.append(notebook)

            return notebooks

        except Exception as e:
            logger.error(f"Error listing notebooks: {e}")
            return []

    def update_notebook(
        self,
        notebook_id: str,
        name: Optional[str] = None,
        description: Optional[str] = None,
        modified_time: Optional[int] = None,
        collaborators: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """Update notebook information

        Args:
            notebook_id: Notebook identifier
            name: New name (optional)
            description: New description (optional)
            modified_time: New modified timestamp (optional)
            collaborators: New collaborators list (optional)
            metadata: New metadata (optional)

        Returns:
            True if successful, False otherwise
        """
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()

            updates = []
            params = []

            if name is not None:
                updates.append("name = ?")
                params.append(name)

            if description is not None:
                updates.append("description = ?")
                params.append(description)

            if modified_time is not None:
                updates.append("modified_time = ?")
                params.append(modified_time)

            if collaborators is not None:
                updates.append("collaborators = ?")
                params.append(json.dumps(collaborators))

            if metadata is not None:
                updates.append("metadata = ?")
                params.append(json.dumps(metadata))

            if not updates:
                return False

            updates.append("updated_at = CURRENT_TIMESTAMP")
            params.append(notebook_id)

            query = f"UPDATE notebooks SET {', '.join(updates)} WHERE notebook_id = ?"
            cursor.execute(query, params)

            conn.commit()
            affected = cursor.rowcount
            conn.close()

            if affected > 0:
                logger.info(f"Notebook updated: {notebook_id}")
                return True

            return False

        except Exception as e:
            logger.error(f"Error updating notebook: {e}")
            return False

    def delete_notebook(self, notebook_id: str) -> bool:
        """Delete a notebook from database

        Args:
            notebook_id: Notebook identifier

        Returns:
            True if successful, False otherwise
        """
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()

            cursor.execute("DELETE FROM notebooks WHERE notebook_id = ?", (notebook_id,))

            conn.commit()
            affected = cursor.rowcount
            conn.close()

            if affected > 0:
                logger.info(f"Notebook deleted: {notebook_id}")
                return True

            return False

        except Exception as e:
            logger.error(f"Error deleting notebook: {e}")
            return False

    def search_notebooks(self, query: str, limit: int = 50) -> List[Dict[str, Any]]:
        """Search notebooks by name or description

        Args:
            query: Search query string
            limit: Maximum number of results

        Returns:
            List of matching notebooks
        """
        try:
            conn = sqlite3.connect(self.db_path)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()

            cursor.execute("""
                SELECT * FROM notebooks
                WHERE name LIKE ? OR description LIKE ?
                ORDER BY created_time DESC
                LIMIT ?
            """, (f"%{query}%", f"%{query}%", limit))

            rows = cursor.fetchall()
            conn.close()

            notebooks = []
            for row in rows:
                notebook = dict(row)
                notebook['collaborators'] = json.loads(notebook['collaborators'])
                notebook['metadata'] = json.loads(notebook['metadata'])
                notebook['public'] = bool(notebook['public'])
                notebooks.append(notebook)

            return notebooks

        except Exception as e:
            logger.error(f"Error searching notebooks: {e}")
            return []

    def get_statistics(self) -> Dict[str, Any]:
        """Get notebook statistics

        Returns:
            Dictionary with statistics
        """
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()

            # Total count
            cursor.execute("SELECT COUNT(*) FROM notebooks")
            total = cursor.fetchone()[0]

            # Count by type
            cursor.execute("""
                SELECT notebook_type, COUNT(*) as count
                FROM notebooks
                GROUP BY notebook_type
            """)
            by_type = {row[0]: row[1] for row in cursor.fetchall()}

            # Count by creator
            cursor.execute("""
                SELECT creator, COUNT(*) as count
                FROM notebooks
                GROUP BY creator
                ORDER BY count DESC
                LIMIT 10
            """)
            by_creator = {row[0]: row[1] for row in cursor.fetchall()}

            conn.close()

            return {
                "total": total,
                "by_type": by_type,
                "by_creator": by_creator
            }

        except Exception as e:
            logger.error(f"Error getting statistics: {e}")
            return {"total": 0, "by_type": {}, "by_creator": {}}
