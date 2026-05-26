import React, { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';

const Dashboard = () => {
  const { t } = useLanguage();
  const [selectedProduct, setSelectedProduct] = useState('all');

  // Mock data for vulnerabilities
  const vulnerabilitiesData = [
    {
      id: 1,
      title: 'CVE-2024-1234',
      description: 'Remote Code Execution in Apache Log4j',
      severity: 'critical',
      product: 'Apache Log4j',
      date: '2024-01-15 14:30',
      affected: '2.0.0 - 2.14.1'
    },
    {
      id: 2,
      title: 'CVE-2024-5678',
      description: 'SQL Injection in WordPress Plugin',
      severity: 'high',
      product: 'WordPress',
      date: '2024-01-15 12:15',
      affected: 'Plugin v3.2.1'
    },
    {
      id: 3,
      title: 'CVE-2024-9012',
      description: 'Cross-Site Scripting in Drupal',
      severity: 'medium',
      product: 'Drupal',
      date: '2024-01-15 10:45',
      affected: 'Core 9.x'
    },
    {
      id: 4,
      title: 'CVE-2024-3456',
      description: 'Privilege Escalation in Linux Kernel',
      severity: 'high',
      product: 'Linux Kernel',
      date: '2024-01-15 09:20',
      affected: '5.15.x'
    }
  ];

  // Mock data for IOC from news
  const iocData = [
    {
      id: 1,
      type: 'IP Address',
      value: '192.168.1.100',
      description: 'Command & Control server for APT29',
      source: 'Bleeping Computer',
      date: '2024-01-15 16:00',
      confidence: 'high'
    },
    {
      id: 2,
      type: 'Domain',
      value: 'malware.example.com',
      description: 'Phishing campaign domain',
      source: 'Security Week',
      date: '2024-01-15 15:30',
      confidence: 'medium'
    },
    {
      id: 3,
      type: 'Hash',
      value: 'a1b2c3d4e5f6...',
      description: 'Ransomware sample hash',
      source: 'The Hacker News',
      date: '2024-01-15 14:45',
      confidence: 'high'
    },
    {
      id: 4,
      type: 'URL',
      value: 'https://evil.com/payload',
      description: 'Malware download URL',
      source: 'Dark Reading',
      date: '2024-01-15 13:20',
      confidence: 'medium'
    }
  ];

  // Mock data for malware files
  const malwareData = [
    {
      id: 1,
      fileName: 'invoice.exe',
      confidentialScore: 95,
      severity: 'critical',
      date: '2024-01-15 17:30',
      size: '2.4 MB',
      type: 'Trojan'
    },
    {
      id: 2,
      fileName: 'document.pdf',
      confidentialScore: 87,
      severity: 'high',
      date: '2024-01-15 16:45',
      size: '1.8 MB',
      type: 'Ransomware'
    },
    {
      id: 3,
      fileName: 'update.zip',
      confidentialScore: 72,
      severity: 'medium',
      date: '2024-01-15 15:20',
      size: '5.2 MB',
      type: 'Backdoor'
    },
    {
      id: 4,
      fileName: 'report.xlsx',
      confidentialScore: 65,
      severity: 'low',
      date: '2024-01-15 14:10',
      size: '890 KB',
      type: 'Spyware'
    }
  ];

  const products = ['all', 'Apache Log4j', 'WordPress', 'Drupal', 'Linux Kernel'];

  const filteredVulnerabilities = selectedProduct === 'all' 
    ? vulnerabilitiesData 
    : vulnerabilitiesData.filter(v => v.product === selectedProduct);

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'critical': return '#dc2626';
      case 'high': return '#ea580c';
      case 'medium': return '#d97706';
      case 'low': return '#059669';
      default: return '#6b7280';
    }
  };

  const getConfidenceColor = (confidence) => {
    switch (confidence) {
      case 'high': return '#dc2626';
      case 'medium': return '#d97706';
      case 'low': return '#059669';
      default: return '#6b7280';
    }
  };

  return (
    <div className="dashboard">
      <div className="dashboard-grid">
        {/* Vulnerabilities Section */}
        <div className="dashboard-section">
          <div className="section-header">
            <div className="section-title">
              <i className="fas fa-shield-alt"></i>
              <h2>{t('newVulnerabilities')}</h2>
            </div>
            <div className="filter-dropdown">
              <select 
                value={selectedProduct} 
                onChange={(e) => setSelectedProduct(e.target.value)}
                className="product-filter"
              >
                {products.map(product => (
                  <option key={product} value={product}>
                    {product === 'all' ? t('allProducts') : product}
                  </option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="vulnerabilities-list">
            {filteredVulnerabilities.map(vuln => (
              <div key={vuln.id} className="vulnerability-item">
                <div className="vuln-header">
                  <h3>{vuln.title}</h3>
                  <span 
                    className="severity-badge"
                    style={{ backgroundColor: getSeverityColor(vuln.severity) }}
                  >
                    {t(vuln.severity)}
                  </span>
                </div>
                <p className="vuln-description">{vuln.description}</p>
                <div className="vuln-details">
                  <span className="product">{vuln.product}</span>
                  <span className="date">{vuln.date}</span>
                </div>
                <div className="affected-versions">
                  <strong>Affected:</strong> {vuln.affected}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* IOC Section */}
        <div className="dashboard-section">
          <div className="section-header">
            <div className="section-title">
              <i className="fas fa-search"></i>
              <h2>{t('iocFromNews')}</h2>
            </div>
          </div>
          
          <div className="ioc-list">
            {iocData.map(ioc => (
              <div key={ioc.id} className="ioc-item">
                <div className="ioc-header">
                  <span className="ioc-type">{ioc.type}</span>
                  <span 
                    className="confidence-badge"
                    style={{ backgroundColor: getConfidenceColor(ioc.confidence) }}
                  >
                    {ioc.confidence}
                  </span>
                </div>
                <div className="ioc-value">{ioc.value}</div>
                <p className="ioc-description">{ioc.description}</p>
                <div className="ioc-details">
                  <span className="source">{ioc.source}</span>
                  <span className="date">{ioc.date}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Malware Files Section */}
        <div className="dashboard-section">
          <div className="section-header">
            <div className="section-title">
              <i className="fas fa-bug"></i>
              <h2>{t('malwareFiles')}</h2>
            </div>
          </div>
          
          <div className="malware-list">
            {malwareData.map(file => (
              <div key={file.id} className="malware-item">
                <div className="file-header">
                  <h3 className="file-name">{file.fileName}</h3>
                  <span 
                    className="severity-badge"
                    style={{ backgroundColor: getSeverityColor(file.severity) }}
                  >
                    {t(file.severity)}
                  </span>
                </div>
                <div className="file-details">
                  <div className="score-section">
                    <span className="score-label">{t('confidentialScore')}:</span>
                    <div className="score-bar">
                      <div 
                        className="score-fill"
                        style={{ 
                          width: `${file.confidentialScore}%`,
                          backgroundColor: file.confidentialScore > 80 ? '#dc2626' : 
                                           file.confidentialScore > 60 ? '#d97706' : '#059669'
                        }}
                      ></div>
                    </div>
                    <span className="score-value">{file.confidentialScore}%</span>
                  </div>
                  <div className="file-info">
                    <span className="file-type">{file.type}</span>
                    <span className="file-size">{file.size}</span>
                    <span className="file-date">{file.date}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard; 