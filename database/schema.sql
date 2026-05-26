-- DFIR Case Management Database Schema
-- Supports: Case Management, RAG (Retrieval-Augmented Generation), Knowledge Graph

-- ============================================================================
-- CORE CASE MANAGEMENT TABLES
-- ============================================================================

-- Cases table - Main incident cases
CREATE TABLE IF NOT EXISTS cases (
    case_id TEXT PRIMARY KEY,
    case_name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'closed', 'archived')),
    priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'critical')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    modified_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP,
    tags TEXT,  -- JSON array of tags
    metadata TEXT  -- JSON for flexible additional fields
);

CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_priority ON cases(priority);

-- Case clients - Clients/endpoints associated with a case
CREATE TABLE IF NOT EXISTS case_clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    client_name TEXT,
    client_info TEXT,  -- JSON with OS, hostname, IP, etc.
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    tools_selected TEXT,  -- JSON array of tool names
    notes TEXT,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE,
    UNIQUE(case_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_case_clients_case_id ON case_clients(case_id);
CREATE INDEX IF NOT EXISTS idx_case_clients_client_id ON case_clients(client_id);

-- Tool results - Analysis results from tools
CREATE TABLE IF NOT EXISTS tool_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    parameters TEXT,  -- JSON with tool parameters (e.g., date filters)
    results_json TEXT,  -- Full JSON results
    results_summary TEXT,  -- Summary for display
    row_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'completed' CHECK(status IN ('pending', 'running', 'completed', 'failed')),
    error_message TEXT,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tool_results_case_id ON tool_results(case_id);
CREATE INDEX IF NOT EXISTS idx_tool_results_client_id ON tool_results(client_id);
CREATE INDEX IF NOT EXISTS idx_tool_results_tool_name ON tool_results(tool_name);
CREATE INDEX IF NOT EXISTS idx_tool_results_executed_at ON tool_results(executed_at DESC);

-- Timeline events - Aggregated timeline from all tools
CREATE TABLE IF NOT EXISTS timeline_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    event_timestamp TIMESTAMP NOT NULL,
    event_timestamp_unix INTEGER,
    event_type TEXT,
    priority TEXT DEFAULT 'medium',
    title TEXT,
    description TEXT,
    details TEXT,  -- JSON with full event details
    icon TEXT,
    tags TEXT,  -- JSON array of tags for filtering
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_timeline_case_id ON timeline_events(case_id);
CREATE INDEX IF NOT EXISTS idx_timeline_timestamp ON timeline_events(event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_timeline_event_type ON timeline_events(event_type);
CREATE INDEX IF NOT EXISTS idx_timeline_priority ON timeline_events(priority);

-- Case notes - Investigation notes
CREATE TABLE IF NOT EXISTS case_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    note_text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    author TEXT,
    note_type TEXT DEFAULT 'general' CHECK(note_type IN ('general', 'observation', 'hypothesis', 'conclusion')),
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_case_notes_case_id ON case_notes(case_id);
CREATE INDEX IF NOT EXISTS idx_case_notes_created_at ON case_notes(created_at DESC);

-- ============================================================================
-- RAG (RETRIEVAL-AUGMENTED GENERATION) TABLES
-- ============================================================================

-- Document chunks - Text chunks for RAG embedding
CREATE TABLE IF NOT EXISTS document_chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    source_type TEXT NOT NULL,  -- 'tool_result', 'timeline_event', 'note', 'artifact'
    source_id INTEGER NOT NULL,  -- ID of the source record
    client_id TEXT,
    tool_name TEXT,
    chunk_text TEXT NOT NULL,
    chunk_index INTEGER DEFAULT 0,
    chunk_metadata TEXT,  -- JSON with additional context
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chunks_case_id ON document_chunks(case_id);
CREATE INDEX IF NOT EXISTS idx_chunks_source ON document_chunks(source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_chunks_tool_name ON document_chunks(tool_name);

-- Vector embeddings - Store embeddings for semantic search
-- Note: SQLite doesn't have native vector support, but we can store as BLOB
-- and use extensions like sqlite-vss or migrate to vector DB later
CREATE TABLE IF NOT EXISTS embeddings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chunk_id INTEGER NOT NULL,
    embedding_model TEXT NOT NULL,  -- e.g., 'text-embedding-3-small'
    embedding_vector BLOB NOT NULL,  -- Binary serialized vector
    embedding_dim INTEGER NOT NULL,  -- Vector dimensions (e.g., 1536)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (chunk_id) REFERENCES document_chunks(id) ON DELETE CASCADE,
    UNIQUE(chunk_id, embedding_model)
);

CREATE INDEX IF NOT EXISTS idx_embeddings_chunk_id ON embeddings(chunk_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_model ON embeddings(embedding_model);

-- ============================================================================
-- KNOWLEDGE GRAPH TABLES
-- ============================================================================

-- Entities - Nodes in the knowledge graph
CREATE TABLE IF NOT EXISTS entities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,  -- 'process', 'file', 'ip_address', 'user', 'domain', 'registry_key', etc.
    entity_value TEXT NOT NULL,  -- The actual value (e.g., IP address, username)
    entity_name TEXT,  -- Display name if different from value
    properties TEXT,  -- JSON with additional properties
    confidence_score REAL DEFAULT 1.0,  -- 0.0 to 1.0
    first_seen TIMESTAMP,
    last_seen TIMESTAMP,
    occurrence_count INTEGER DEFAULT 1,
    risk_score REAL DEFAULT 0.0,  -- 0.0 (benign) to 10.0 (critical)
    tags TEXT,  -- JSON array of tags
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE,
    UNIQUE(case_id, entity_type, entity_value)
);

CREATE INDEX IF NOT EXISTS idx_entities_case_id ON entities(case_id);
CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(entity_type);
CREATE INDEX IF NOT EXISTS idx_entities_value ON entities(entity_value);
CREATE INDEX IF NOT EXISTS idx_entities_risk ON entities(risk_score DESC);

-- Relationships - Edges in the knowledge graph
CREATE TABLE IF NOT EXISTS relationships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    source_entity_id INTEGER NOT NULL,
    target_entity_id INTEGER NOT NULL,
    relationship_type TEXT NOT NULL,  -- 'connected_to', 'executed', 'modified', 'accessed', etc.
    properties TEXT,  -- JSON with additional properties
    evidence_source TEXT,  -- JSON array of evidence (tool_result_id, timeline_event_id)
    confidence_score REAL DEFAULT 1.0,
    first_seen TIMESTAMP,
    last_seen TIMESTAMP,
    occurrence_count INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE,
    FOREIGN KEY (source_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (target_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_relationships_case_id ON relationships(case_id);
CREATE INDEX IF NOT EXISTS idx_relationships_source ON relationships(source_entity_id);
CREATE INDEX IF NOT EXISTS idx_relationships_target ON relationships(target_entity_id);
CREATE INDEX IF NOT EXISTS idx_relationships_type ON relationships(relationship_type);

-- ============================================================================
-- IOC (INDICATORS OF COMPROMISE) TABLES
-- ============================================================================

-- IOCs - Track indicators across cases
CREATE TABLE IF NOT EXISTS iocs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ioc_type TEXT NOT NULL,  -- 'ip', 'domain', 'hash', 'url', 'email', 'file_path'
    ioc_value TEXT NOT NULL,
    description TEXT,
    severity TEXT DEFAULT 'medium' CHECK(severity IN ('low', 'medium', 'high', 'critical')),
    source TEXT,  -- Where this IOC came from
    first_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    active BOOLEAN DEFAULT 1,
    tags TEXT,  -- JSON array
    UNIQUE(ioc_type, ioc_value)
);

CREATE INDEX IF NOT EXISTS idx_iocs_type ON iocs(ioc_type);
CREATE INDEX IF NOT EXISTS idx_iocs_value ON iocs(ioc_value);
CREATE INDEX IF NOT EXISTS idx_iocs_severity ON iocs(severity);

-- Case IOCs - Link IOCs to cases
CREATE TABLE IF NOT EXISTS case_iocs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    ioc_id INTEGER NOT NULL,
    detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    detection_source TEXT,  -- tool_name or entity_id
    notes TEXT,
    FOREIGN KEY (case_id) REFERENCES cases(case_id) ON DELETE CASCADE,
    FOREIGN KEY (ioc_id) REFERENCES iocs(id) ON DELETE CASCADE,
    UNIQUE(case_id, ioc_id)
);

CREATE INDEX IF NOT EXISTS idx_case_iocs_case_id ON case_iocs(case_id);
CREATE INDEX IF NOT EXISTS idx_case_iocs_ioc_id ON case_iocs(ioc_id);

-- ============================================================================
-- AUDIT LOG
-- ============================================================================

-- Audit log - Track all changes for forensics
CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    action TEXT NOT NULL,  -- 'create', 'update', 'delete', 'query'
    table_name TEXT NOT NULL,
    record_id TEXT,
    changes TEXT,  -- JSON with before/after values
    user_agent TEXT,
    ip_address TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_table ON audit_log(table_name);

-- ============================================================================
-- TRIGGERS FOR AUTOMATIC UPDATES
-- ============================================================================

-- Update modified_at timestamp on cases update
CREATE TRIGGER IF NOT EXISTS update_cases_modified_at
AFTER UPDATE ON cases
FOR EACH ROW
BEGIN
    UPDATE cases SET modified_at = CURRENT_TIMESTAMP WHERE case_id = NEW.case_id;
END;

-- Update case modified_at when case_clients is modified
CREATE TRIGGER IF NOT EXISTS update_cases_on_client_change
AFTER INSERT ON case_clients
FOR EACH ROW
BEGIN
    UPDATE cases SET modified_at = CURRENT_TIMESTAMP WHERE case_id = NEW.case_id;
END;

-- Update case modified_at when tool_results is added
CREATE TRIGGER IF NOT EXISTS update_cases_on_results
AFTER INSERT ON tool_results
FOR EACH ROW
BEGIN
    UPDATE cases SET modified_at = CURRENT_TIMESTAMP WHERE case_id = NEW.case_id;
END;

-- Update case modified_at when notes are added
CREATE TRIGGER IF NOT EXISTS update_cases_on_notes
AFTER INSERT ON case_notes
FOR EACH ROW
BEGIN
    UPDATE cases SET modified_at = CURRENT_TIMESTAMP WHERE case_id = NEW.case_id;
END;

-- ============================================================================
-- VIEWS FOR COMMON QUERIES
-- ============================================================================

-- View: Case summary with client count
CREATE VIEW IF NOT EXISTS v_case_summary AS
SELECT
    c.case_id,
    c.case_name,
    c.description,
    c.status,
    c.priority,
    c.created_at,
    c.modified_at,
    COUNT(DISTINCT cc.client_id) as client_count,
    COUNT(DISTINCT tr.id) as tool_result_count,
    COUNT(DISTINCT te.id) as timeline_event_count
FROM cases c
LEFT JOIN case_clients cc ON c.case_id = cc.case_id
LEFT JOIN tool_results tr ON c.case_id = tr.case_id
LEFT JOIN timeline_events te ON c.case_id = te.case_id
GROUP BY c.case_id;

-- View: Timeline with client and tool info
CREATE VIEW IF NOT EXISTS v_timeline_enriched AS
SELECT
    te.*,
    cc.client_name,
    cc.client_info
FROM timeline_events te
LEFT JOIN case_clients cc ON te.case_id = cc.case_id AND te.client_id = cc.client_id
ORDER BY te.event_timestamp DESC;

-- View: Entities with relationship count
CREATE VIEW IF NOT EXISTS v_entity_summary AS
SELECT
    e.*,
    COUNT(DISTINCT r1.id) as outgoing_relationships,
    COUNT(DISTINCT r2.id) as incoming_relationships
FROM entities e
LEFT JOIN relationships r1 ON e.id = r1.source_entity_id
LEFT JOIN relationships r2 ON e.id = r2.target_entity_id
GROUP BY e.id;
