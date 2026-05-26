# Security Integrations API

Phase 1: Configuration-only — store connection settings and test connectivity. Data forwarding will be implemented in Phase 2.

## Supported Providers

### SIEM

| Provider | Key | Auth Header |
|----------|-----|-------------|
| Splunk | `splunk` | `Bearer` |
| Elastic SIEM | `elastic_siem` | `ApiKey` |
| IBM QRadar | `ibm_qradar` | `SEC` |
| Microsoft Sentinel | `microsoft_sentinel` | `Bearer` |

### SOAR

| Provider | Key | Auth Header |
|----------|-----|-------------|
| Palo Alto XSOAR | `paloalto_xsoar` | `Bearer` |
| Splunk SOAR | `splunk_soar` | `Bearer` |
| IBM Resilient | `ibm_resilient` | `Bearer` |
| TheHive | `thehive` | `Bearer` |

### Threat Intelligence

| Provider | Key | Auth Header | Fixed Base URL |
|----------|-----|-------------|----------------|
| MISP | `misp` | `Authorization` | — |
| OpenCTI | `opencti` | `Bearer` | — |
| VirusTotal | `virustotal` | `x-apikey` | `https://www.virustotal.com` |
| AbuseIPDB | `abuseipdb` | `Key` | `https://api.abuseipdb.com` |
| AlienVault OTX | `alienvault_otx` | `X-OTX-API-KEY` | `https://otx.alienvault.com` |

## API Endpoints

Base path: `/api/integrations`

### GET /types

Returns the static catalogue of supported providers grouped by type.

**Response:**
```json
{
  "siem": [
    {
      "key": "splunk",
      "display_name": "Splunk",
      "description": "Splunk Enterprise / Splunk Cloud SIEM",
      "required_fields": ["api_url", "api_key"],
      "optional_fields": ["index", "source_type"]
    }
  ],
  "soar": [...],
  "threat_intel": [...]
}
```

### GET /

List all configured integrations. API keys are masked.

**Response:** Array of integration objects.

### GET /{id}

Get a single integration by UUID.

### POST /

Create a new integration configuration.

**Request:**
```json
{
  "integration_type": "threat_intel",
  "provider": "virustotal",
  "display_name": "VirusTotal Production",
  "enabled": false,
  "api_url": null,
  "api_key": "your-api-key-here",
  "extra_config": {}
}
```

### PUT /{id}

Update an existing integration. Only provided fields are updated. Leave `api_key` empty to keep the current key.

**Request:**
```json
{
  "display_name": "VirusTotal (Updated)",
  "api_url": null,
  "api_key": "new-key-if-changing",
  "extra_config": {}
}
```

### DELETE /{id}

Delete an integration configuration.

### POST /{id}/test

Test connectivity to the provider's health endpoint. Updates `connection_status`, `last_tested_at`, and `last_error` in the database.

**Response:**
```json
{
  "success": true,
  "error": null,
  "integration": { "...": "full integration object" }
}
```

### PATCH /{id}/toggle

Toggle `enabled` on/off. Returns the updated integration object.

## Database Schema

Table: `security_integrations`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | Primary key |
| `integration_type` | String | `siem`, `soar`, or `threat_intel` |
| `provider` | String | Provider key (e.g. `splunk`) |
| `display_name` | String | User-facing label |
| `enabled` | Boolean | Default `false` |
| `api_url` | String | Nullable — some providers have fixed base URLs |
| `api_key_encrypted` | String | Stored in DB, never returned to frontend |
| `extra_config` | JSON | Provider-specific optional fields |
| `connection_status` | String | `connected`, `error`, or `unknown` |
| `last_tested_at` | DateTime(tz) | Last test-connection timestamp |
| `last_error` | Text | Error message from last failed test |
| `created_at` | DateTime(tz) | Auto-set |
| `updated_at` | DateTime(tz) | Auto-updated |

## Configuration Guide

1. Navigate to the **Integrations** page in the sidebar.
2. Select the category tab: **SIEM**, **SOAR**, or **Threat Intelligence**.
3. Click **Configure** on a provider card.
4. Enter the **API URL** (if required) and **API Key**.
5. Click **Save Configuration**.
6. Click **Test Connection** to verify connectivity.
7. Toggle the switch to enable the integration.
