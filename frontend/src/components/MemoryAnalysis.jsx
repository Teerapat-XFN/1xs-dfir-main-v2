import React, { useState, useRef } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import './MemoryAnalysis.css';

const MemoryAnalysis = () => {
  const { t } = useLanguage();
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analyzeResult, setAnalyzeResult] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const fileInputRef = useRef(null);

  const handleFileUpload = async (event) => {
    const files = Array.from(event.target.files);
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
          fileObj: file
        };

        setUploadedFiles([fileInfo]); // รองรับแค่ไฟล์เดียว
      }

      // Here you would typically send the file to your backend
      // For now, we'll just simulate saving to current directory
      console.log('Files would be saved to current directory:', files);
      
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

  const handleRemoveFile = () => {
    setUploadedFiles([]);
    setAnalyzeResult(null);
  };

  const handleSubmit = async () => {
    if (uploadedFiles.length === 0) return;
    setIsSubmitting(true);
    setSubmitProgress(0);
    setAnalyzeResult(null);
    
    const file = uploadedFiles[0].fileObj;
    const formData = new FormData();
    formData.append('file', file);
    
    let progressInterval;
    
    try {
      // Simulate progress during file upload to backend
      progressInterval = setInterval(() => {
        setSubmitProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return 90;
          }
          return prev + 10;
        });
      }, 200);

      const response = await fetch('http://localhost:8100/analyze-memory/', {
        method: 'POST',
        body: formData,
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      clearInterval(progressInterval);
      setSubmitProgress(100);
      
      // เริ่มการวิเคราะห์ด้วย Volatility
      setIsAnalyzing(true);
      setAnalysisProgress(0);
      
      // Simulate analysis progress with different stages
      const analysisStages = [
        { name: 'System Info', progress: 10 },
        { name: 'Process Analysis', progress: 25 },
        { name: 'Network Analysis', progress: 40 },
        { name: 'Malware Detection', progress: 60 },
        { name: 'DLL Analysis', progress: 75 },
        { name: 'Kernel Analysis', progress: 90 },
        { name: 'Finalizing', progress: 100 }
      ];
      
      for (let i = 0; i < analysisStages.length; i++) {
        const stage = analysisStages[i];
        setAnalysisProgress(stage.progress);
        // รอสักครู่เพื่อจำลองการวิเคราะห์
        await new Promise(resolve => setTimeout(resolve, 800));
      }
      
      const data = await response.json();
      setAnalyzeResult(data.result);
      
    } catch (error) {
      console.error('Submit error:', error);
      if (progressInterval) {
        clearInterval(progressInterval);
      }
      setSubmitProgress(0);
      setAnalyzeResult({ status: 'error', message: 'Failed to analyze file. Please check if the API server is running.' });
    } finally {
      setIsSubmitting(false);
      setIsAnalyzing(false);
      // Reset progress after a short delay
      setTimeout(() => {
        setSubmitProgress(0);
        setAnalysisProgress(0);
      }, 1000);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };



  return (
    <div className="memory-analysis">
      <div className="page-header">
        <h1>{t('memoryAnalysis')}</h1>
        <p>{t('memoryAnalysisDesc')}</p>
      </div>

      <div className="upload-section">
        <div 
          className="upload-area"
          onDragOver={handleRemoveFile.length === 0 ? handleDragOver : undefined}
          onDragLeave={handleRemoveFile.length === 0 ? handleDragLeave : undefined}
          onDrop={handleRemoveFile.length === 0 ? handleDrop : undefined}
        >
          {uploadedFiles.length === 0 ? (
            <div className="upload-content">
              <i className="fas fa-cloud-upload-alt"></i>
              <h3>{t('uploadMemoryDump')}</h3>
              <p>{t('dragDropOrClick')}</p>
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
                accept=".dmp,.raw,.bin,.mem,.hdd,.img"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />
            </div>
          ) : (
            <div className="uploaded-file-summary">
              <span className="file-name">{uploadedFiles[0].name}</span>
              <span className="file-size">{formatFileSize(uploadedFiles[0].size)}</span>
              <button 
                className="remove-btn"
                onClick={handleRemoveFile}
                title={t('delete')}
                disabled={isSubmitting}
              >
                <i className="fas fa-trash"></i>
              </button>
              <button 
                className="analyze-btn"
                onClick={handleSubmit}
                disabled={isSubmitting}
                style={{ marginLeft: '1rem' }}
              >
                {isSubmitting ? t('uploading') : t('submit')}
              </button>
            </div>
          )}
          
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
          
          {isSubmitting && (
            <div className="upload-progress">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${submitProgress}%` }}
                ></div>
              </div>
              <span>{submitProgress}% - {t('uploading')}</span>
            </div>
          )}
          
          {isAnalyzing && (
            <div className="upload-progress">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${analysisProgress}%`, backgroundColor: '#10b981' }}
                ></div>
              </div>
              <span>{analysisProgress}% - Analyzing with Volatility</span>
            </div>
          )}
        </div>
      </div>
              {analyzeResult && (
          <div className="analyze-result">
            <h4>Analysis Results</h4>
            
            {/* AI Analysis Section */}
            {analyzeResult.ai_analysis && (
              <div className="ai-analysis-section">
                <h5><i className="fas fa-robot"></i> AI Analysis Summary</h5>
                
                {/* Final Summary */}
                {analyzeResult.ai_analysis.final_summary && (
                  <div className="final-summary">
                    <div className="summary-header">
                      <h6>Executive Summary</h6>
                      <span className={`risk-badge risk-${analyzeResult.ai_analysis.final_summary.overall_risk?.toLowerCase()}`}>
                        {analyzeResult.ai_analysis.final_summary.overall_risk || 'UNKNOWN'}
                      </span>
                    </div>
                    
                    <div className="summary-content">
                      <p className="summary-text">{analyzeResult.ai_analysis.final_summary.summary}</p>
                      
                      <div className="summary-details">
                        <div className="detail-section">
                          <h7>Key Findings:</h7>
                          <ul>
                            {analyzeResult.ai_analysis.final_summary.key_findings?.map((finding, index) => (
                              <li key={index}>{finding}</li>
                            ))}
                          </ul>
                        </div>
                        
                        <div className="detail-section">
                          <h7>Security Threats:</h7>
                          <ul>
                            {analyzeResult.ai_analysis.final_summary.security_threats?.map((threat, index) => (
                              <li key={index}>{threat}</li>
                            ))}
                          </ul>
                        </div>
                        
                        <div className="detail-section">
                          <h7>Recommendations:</h7>
                          <ul>
                            {analyzeResult.ai_analysis.final_summary.recommendations?.map((rec, index) => (
                              <li key={index}>{rec}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Tool Analysis Results */}
                {analyzeResult.ai_analysis.tool_analysis && (
                  <div className="tool-analysis">
                    <h6>Individual Tool Analysis</h6>
                    <div className="tool-grid">
                      {analyzeResult.ai_analysis.tool_analysis.map((tool, index) => (
                        <div key={index} className="tool-card">
                          <div className="tool-header">
                            <span className="tool-name">{tool.tool_name}</span>
                            <span className={`risk-badge risk-${tool.risk_level?.toLowerCase()}`}>
                              {tool.risk_level || 'UNKNOWN'}
                            </span>
                          </div>
                          
                          <div className="tool-content">
                            <p className="tool-explanation">{tool.explanation}</p>
                            
                            {tool.anomalies && tool.anomalies.length > 0 && (
                              <div className="tool-anomalies">
                                <strong>Anomalies:</strong>
                                <ul>
                                  {tool.anomalies.map((anomaly, idx) => (
                                    <li key={idx}>{anomaly}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            
                            {tool.malware_indicators && tool.malware_indicators.length > 0 && (
                              <div className="tool-malware">
                                <strong>Malware Indicators:</strong>
                                <ul>
                                  {tool.malware_indicators.map((indicator, idx) => (
                                    <li key={idx}>{indicator}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* Raw Results */}
            <div className="raw-results">
              <h5>Raw Analysis Results</h5>
              <pre style={{ background: '#f3f4f6', padding: '1rem', borderRadius: '10px', overflowX: 'auto' }}>
                {JSON.stringify(analyzeResult, null, 2)}
              </pre>
            </div>
          </div>
        )}


    </div>
  );
};

export default MemoryAnalysis; 