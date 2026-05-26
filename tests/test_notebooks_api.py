#!/usr/bin/env python3
# Test notebooks API directly

import sys
import os
sys.path.insert(0, os.path.dirname(__file__))

from velociraptor_agent.notebook_manager import NotebookManager

# Test database connection
db_path = "/Users/arsene/code/consolidate_web_sse_v2/velociraptor_agent/notebooks.db"
print(f"Testing database: {db_path}")
print(f"Database exists: {os.path.exists(db_path)}")
print()

manager = NotebookManager(db_path=db_path)

# List all notebooks
notebooks = manager.list_notebooks(limit=100)

print(f"Found {len(notebooks)} notebooks:")
print("=" * 70)

for nb in notebooks:
    print(f"ID: {nb['notebook_id']}")
    print(f"Name: {nb['name']}")
    print(f"Description: {nb['description']}")
    print(f"Creator: {nb['creator']}")
    print(f"Created: {nb['created_time']}")
    print(f"Type: {nb.get('notebook_type', 'N/A')}")
    print("-" * 70)

# Test get statistics
stats = manager.get_statistics()
print(f"\nStatistics:")
print(f"Total: {stats['total']}")
print(f"By Type: {stats['by_type']}")
print(f"By Creator: {stats['by_creator']}")
