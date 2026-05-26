import React, { useState, useRef } from 'react';
import { useLanguage } from '../contexts/LanguageContext';

const TriageConfiguration = () => {
  const { t } = useLanguage();
  const [uploadedYamlFiles, setUploadedYamlFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef(null);

  const handleFileUpload = async (event) => {
    const files = Array.from(event.target.files).filter(file => 
      file.name.endsWith('.yaml') || file.name.endsWith('.yml')
    );
    
    if (files.length === 0) {
      alert('Please select YAML files only');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        // Simulate upload progress
        for (let progress = 0; progress <= 100; progress += 10) {
          setUploadProgress(progress);
          await new Promise(resolve => setTimeout(resolve, 50));
        }

        // Create file info object
        const fileInfo = {
          id: Date.now() + i,
          name: file.name,
          size: file.size,
          type: file.type,
          uploadDate: new Date().toLocaleString(),
          status: 'uploaded',
          content: await file.text() // Read file content for preview
        };

        setUploadedYamlFiles(prev => [...prev, fileInfo]);
      }

      // Save to localStorage
      const updatedFiles = [...uploadedYamlFiles];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileInfo = {
          id: Date.now() + i,
          name: file.name,
          size: file.size,
          type: file.type,
          uploadDate: new Date().toLocaleString(),
          status: 'uploaded',
          content: await file.text()
        };
        updatedFiles.push(fileInfo);
      }
      
      localStorage.setItem('uploadedYamlFiles', JSON.stringify(updatedFiles));

      // Here you would typically send the file to your backend
      // For now, we'll just simulate saving to current directory
      console.log('YAML files would be saved to current directory:', files);
      
    } catch (error) {
      console.error('Upload error:', error);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.currentTarget.classList.add('drag-over');
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.currentTarget.classList.remove('drag-over');
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.currentTarget.classList.remove('drag-over');
    const files = event.dataTransfer.files;
    if (files.length > 0) {
      handleFileUpload({ target: { files } });
    }
  };

  const removeFile = (fileId) => {
    setUploadedYamlFiles(prev => prev.filter(file => file.id !== fileId));
  };

  const downloadFile = (file) => {
    const blob = new Blob([file.content], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="triage-configuration">
      <div className="page-header">
        <h1>{t('triageConfiguration')}</h1>
        <p>{t('triageConfigurationDesc')}</p>
      </div>

      <div className="upload-section">
        <div 
          className="upload-area"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="upload-content">
            <i className="fas fa-file-code"></i>
            <h3>{t('uploadYamlConfig')}</h3>
            <p>{t('dragDropOrClick')} (.yaml, .yml)</p>
            <button 
              className="upload-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? t('uploading') : t('selectFiles')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".yaml,.yml"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </div>
          
          {isUploading && (
            <div className="upload-progress">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${uploadProgress}%` }}
                ></div>
              </div>
              <span>{uploadProgress}%</span>
            </div>
          )}
        </div>
      </div>

      {uploadedYamlFiles.length > 0 && (
        <div className="uploaded-files">
          <h3>{t('yamlFiles')}</h3>
          <div className="files-grid">
            {uploadedYamlFiles.map((file) => (
              <div key={file.id} className="file-card">
                <div className="file-icon">
                  <i className="fas fa-file-code"></i>
                </div>
                <div className="file-info">
                  <h4>{file.name}</h4>
                  <p>{formatFileSize(file.size)}</p>
                  <p className="upload-date">{file.uploadDate}</p>
                </div>
                <div className="file-actions">
                  <button 
                    className="download-btn"
                    onClick={() => downloadFile(file)}
                  >
                    <i className="fas fa-download"></i>
                    {t('download')}
                  </button>
                  <button 
                    className="remove-btn"
                    onClick={() => removeFile(file.id)}
                  >
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default TriageConfiguration; 