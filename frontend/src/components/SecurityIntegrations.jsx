import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { toast } from 'react-toastify';
import './SecurityIntegrations.css';

const CATEGORIES = [
  { key: 'siem', label: 'integrationsCategorySiem' },
  { key: 'soar', label: 'integrationsCategorySoar' },
  { key: 'threat_intel', label: 'integrationsCategoryThreatIntel' },
];

// Whitelist of providers to show per category. To re-enable others, add their key here.
const VISIBLE_PROVIDERS = {
  siem: ['splunk', 'wazuh'],
  soar: ['tracecat'],
  threat_intel: ['misp', 'virustotal'],
};

const PROVIDER_ICONS = {
  splunk: 'fas fa-chart-pie',
  elastic_siem: 'fas fa-search',
  ibm_qradar: 'fas fa-shield-alt',
  microsoft_sentinel: 'fas fa-cloud',
  wazuh: 'fas fa-eye',
  paloalto_xsoar: 'fas fa-robot',
  splunk_soar: 'fas fa-bolt',
  ibm_resilient: 'fas fa-life-ring',
  thehive: 'fas fa-hive',
  tracecat: 'fas fa-cat',
  misp: 'fas fa-share-alt',
  opencti: 'fas fa-project-diagram',
  virustotal: 'fas fa-virus',
  abuseipdb: 'fas fa-ban',
  alienvault_otx: 'fas fa-satellite-dish',
};

const SecurityIntegrations = () => {
  const { t } = useLanguage();
  const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

  const [activeCategory, setActiveCategory] = useState('siem');
  const [providerTypes, setProviderTypes] = useState({});
  const [integrations, setIntegrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalProvider, setModalProvider] = useState(null);
  const [modalData, setModalData] = useState({
    id: null,
    display_name: '',
    api_url: '',
    api_key: '',
    extra_config: {},
  });
  const [showApiKey, setShowApiKey] = useState(false);
  const [saving, setSaving] = useState(false);

  // Fetch provider types + existing integrations (independent so one failure doesn't block the other)
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const typesRes = await fetch(`${apiUrl}/api/integrations/types`);
      if (typesRes.ok) {
        setProviderTypes(await typesRes.json());
      } else {
        console.error('integrations/types returned', typesRes.status);
      }
    } catch (err) {
      console.error('Failed to load provider types', err);
    }
    try {
      const intRes = await fetch(`${apiUrl}/api/integrations/`);
      if (intRes.ok) {
        setIntegrations(await intRes.json());
      }
    } catch (err) {
      console.error('Failed to load integrations list', err);
    }
    setLoading(false);
  }, [apiUrl]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Find configured integration for a provider key
  const getConfigured = (providerKey) =>
    integrations.find((i) => i.provider === providerKey);

  // ── CRUD ──

  const openConfigModal = (provider, existingIntegration) => {
    setModalProvider(provider);
    if (existingIntegration) {
      setModalData({
        id: existingIntegration.id,
        display_name: existingIntegration.display_name,
        api_url: existingIntegration.api_url || '',
        api_key: '', // never pre-fill
        extra_config: existingIntegration.extra_config || {},
      });
    } else {
      setModalData({
        id: null,
        display_name: provider.display_name,
        api_url: '',
        api_key: '',
        extra_config: {},
      });
    }
    setShowApiKey(false);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalProvider(null);
  };

  const handleSave = async () => {
    if (!modalProvider) return;
    setSaving(true);
    try {
      const isUpdate = !!modalData.id;
      const url = isUpdate
        ? `${apiUrl}/api/integrations/${modalData.id}`
        : `${apiUrl}/api/integrations/`;

      const payload = isUpdate
        ? {
            display_name: modalData.display_name,
            api_url: modalData.api_url || null,
            extra_config: modalData.extra_config,
            ...(modalData.api_key ? { api_key: modalData.api_key } : {}),
          }
        : {
            integration_type: activeCategory,
            provider: modalProvider.key,
            display_name: modalData.display_name,
            api_url: modalData.api_url || null,
            api_key: modalData.api_key || null,
            extra_config: modalData.extra_config,
          };

      const res = await fetch(url, {
        method: isUpdate ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error(await res.text());

      toast.success(t(isUpdate ? 'integrationsUpdated' : 'integrationsCreated'));
      closeModal();
      fetchData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (integrationId) => {
    if (!window.confirm(t('integrationsDeleteConfirm'))) return;
    try {
      const res = await fetch(`${apiUrl}/api/integrations/${integrationId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(await res.text());
      toast.success(t('integrationsDeleted'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleTestConnection = async (integrationId) => {
    setTestingId(integrationId);
    try {
      const res = await fetch(`${apiUrl}/api/integrations/${integrationId}/test`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t('integrationsTestSuccess'));
      } else {
        toast.error(`${t('integrationsTestFailed')}: ${data.error || ''}`);
      }
      fetchData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTestingId(null);
    }
  };

  const handleToggle = async (integrationId) => {
    try {
      const res = await fetch(`${apiUrl}/api/integrations/${integrationId}/toggle`, {
        method: 'PATCH',
      });
      if (!res.ok) throw new Error(await res.text());
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // ── Render helpers ──

  const renderStatusBadge = (status) => {
    const labelKey =
      status === 'connected'
        ? 'integrationsConnected'
        : status === 'error'
        ? 'integrationsError'
        : 'integrationsUnknown';
    return (
      <span className={`integration-status ${status || 'unknown'}`}>
        <span className="status-dot" />
        {t(labelKey)}
      </span>
    );
  };

  const renderCard = (provider) => {
    const configured = getConfigured(provider.key);
    const isTesting = testingId === configured?.id;
    const icon = PROVIDER_ICONS[provider.key] || 'fas fa-plug';

    return (
      <div className="integration-card" key={provider.key}>
        <div className="integration-card-header">
          <div className="integration-card-info">
            <div className={`integration-icon ${activeCategory}`}>
              <i className={icon} />
            </div>
            <div>
              <p className="integration-card-title">{provider.display_name}</p>
              <p className="integration-card-desc">{provider.description}</p>
            </div>
          </div>
          {configured && (
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={configured.enabled}
                onChange={() => handleToggle(configured.id)}
              />
              <span className="toggle-slider" />
            </label>
          )}
        </div>

        {configured ? (
          <>
            {renderStatusBadge(configured.connection_status)}
            {configured.last_error && (
              <div className="integration-last-error">
                {configured.last_error}
              </div>
            )}
          </>
        ) : (
          <p className="integration-not-configured">{t('integrationsUnknown')}</p>
        )}

        <div className="integration-card-actions">
          <button
            className="integration-btn primary"
            onClick={() => openConfigModal(provider, configured)}
          >
            <i className="fas fa-cog" /> {t('integrationsConfigure')}
          </button>
          {configured && (
            <>
              <button
                className="integration-btn"
                onClick={() => handleTestConnection(configured.id)}
                disabled={isTesting}
              >
                <i className={isTesting ? 'fas fa-spinner fa-spin' : 'fas fa-plug'} />
                {isTesting ? t('integrationsTesting') : t('integrationsTestConnection')}
              </button>
              <button
                className="integration-btn danger"
                onClick={() => handleDelete(configured.id)}
                title={t('integrationsDelete')}
              >
                <i className="fas fa-trash-alt" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  // ── Main render ──

  const allProviders = providerTypes[activeCategory] || [];
  const allowedKeys = VISIBLE_PROVIDERS[activeCategory] || [];
  const currentProviders = allProviders.filter((p) => allowedKeys.includes(p.key));

  return (
    <div className="integrations-page">
      <div className="integrations-header">
        <h2>{t('integrations')}</h2>
        <p>{t('integrationsDesc')}</p>
      </div>

      {/* Category tabs */}
      <div className="integrations-tabs">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            className={`integrations-tab ${activeCategory === cat.key ? 'active' : ''}`}
            onClick={() => setActiveCategory(cat.key)}
          >
            {t(cat.label)}
          </button>
        ))}
      </div>

      {/* Cards */}
      {loading ? (
        <div className="integration-loading">
          <i className="fas fa-spinner" />
        </div>
      ) : currentProviders.length === 0 ? (
        <div className="integrations-empty">
          <i className="fas fa-plug" />
          <p>No providers available</p>
        </div>
      ) : (
        <div className="integrations-grid">
          {currentProviders.map(renderCard)}
        </div>
      )}

      {/* Configuration Modal */}
      {modalOpen && modalProvider && (
        <div className="integration-modal-overlay" onClick={closeModal}>
          <div className="integration-modal" onClick={(e) => e.stopPropagation()}>
            <div className="integration-modal-header">
              <h3>{modalProvider.display_name}</h3>
              <button className="integration-modal-close" onClick={closeModal}>
                &times;
              </button>
            </div>

            <div className="integration-modal-body">
              {/* Display Name */}
              <div className="integration-form-group">
                <label>{t('integrationsDisplayName')}</label>
                <input
                  type="text"
                  value={modalData.display_name}
                  onChange={(e) =>
                    setModalData((d) => ({ ...d, display_name: e.target.value }))
                  }
                  placeholder={modalProvider.display_name}
                />
              </div>

              {/* API URL — show only if required or if provider has no base_url */}
              {modalProvider.required_fields?.includes('api_url') && (
                <div className="integration-form-group">
                  <label>{t('integrationsApiUrl')}</label>
                  <input
                    type="text"
                    value={modalData.api_url}
                    onChange={(e) =>
                      setModalData((d) => ({ ...d, api_url: e.target.value }))
                    }
                    placeholder="https://..."
                  />
                </div>
              )}

              {/* API Key */}
              <div className="integration-form-group">
                <label>{t('integrationsApiKey')}</label>
                <div className="api-key-wrapper">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={modalData.api_key}
                    onChange={(e) =>
                      setModalData((d) => ({ ...d, api_key: e.target.value }))
                    }
                    placeholder={modalData.id ? '(leave blank to keep current)' : 'Enter API key'}
                  />
                  <button
                    className="api-key-toggle"
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    <i className={showApiKey ? 'fas fa-eye-slash' : 'fas fa-eye'} />
                  </button>
                </div>
              </div>

              {/* Extra Config (dynamic from optional_fields) */}
              {modalProvider.optional_fields?.length > 0 && (
                <div className="extra-config-section">
                  <h4>{t('integrationsExtraConfig')}</h4>
                  {modalProvider.optional_fields.map((field) => (
                    <div className="integration-form-group" key={field}>
                      <label>{field}</label>
                      <input
                        type="text"
                        value={modalData.extra_config[field] || ''}
                        onChange={(e) =>
                          setModalData((d) => ({
                            ...d,
                            extra_config: {
                              ...d.extra_config,
                              [field]: e.target.value,
                            },
                          }))
                        }
                        placeholder={field}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="integration-modal-footer">
              <button className="integration-btn" onClick={closeModal}>
                {t('integrationsCancel')}
              </button>
              <button
                className="integration-btn primary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <i className="fas fa-spinner fa-spin" />
                ) : (
                  t('integrationsSave')
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SecurityIntegrations;
