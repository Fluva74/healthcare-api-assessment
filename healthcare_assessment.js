const axios = require('axios');

const API_KEY = 'ak_9d4a4a83f0986536456bcff359706d00fe5924d1a47f5729';
const BASE_URL = 'https://assessment.ksensetech.com/api';

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // ms

// Risk scoring functions
function calculateBloodPressureRisk(bpString) {
  if (!bpString || typeof bpString !== 'string') return 0;
  
  const parts = bpString.split('/');
  if (parts.length !== 2) return 0;
  
  // Extract numeric values from BP string
  const systolicMatch = parts[0].match(/\d+/);
  const diastolicMatch = parts[1].match(/\d+/);
  
  if (!systolicMatch || !diastolicMatch) return 0;
  
  const systolic = parseInt(systolicMatch[0], 10);
  const diastolic = parseInt(diastolicMatch[0], 10);
  
  if (isNaN(systolic) || isNaN(diastolic)) return 0;
  
  // Stage 2
  if (systolic >= 140 || diastolic >= 90) return 4;
  // Stage 1
  if (systolic >= 130 || diastolic >= 80) return 3;
  // Elevated
  if (systolic >= 120 && systolic <= 129 && diastolic < 80) return 2;
  // Normal
  if (systolic < 120 && diastolic < 80) return 1;
  
  return 0;
}

function calculateTemperatureRisk(temp) {
  if (temp === null || temp === undefined) return 0;
  
  // Handle string temperatures (e.g., "98.6F" or "37C")
  let tempStr = String(temp).replace(/[^0-9.]/g, '');
  const temperature = parseFloat(tempStr);
  
  if (isNaN(temperature)) return 0;
  
  // High Fever
  if (temperature >= 101.0) return 2;
  // Low Fever
  if (temperature >= 99.6 && temperature <= 100.9) return 1;
  // Normal
  if (temperature <= 99.5) return 0;
  
  return 0;
}

function calculateAgeRisk(age) {
  if (age === null || age === undefined) return 0;
  
  // Handle different age formats
  let ageValue = age;
  if (typeof age === 'string') {
    // Try to extract numeric value from string
    const match = age.match(/\d+/);
    if (!match) return 0;
    ageValue = match[0];
  }
  
  const ageNum = parseInt(ageValue, 10);
  if (isNaN(ageNum) || ageNum < 0) return 0;
  
  // Over 65
  if (ageNum > 65) return 2;
  // 40-65 inclusive
  if (ageNum >= 40 && ageNum <= 65) return 1;
  // Under 40
  if (ageNum < 40) return 1;
  
  return 0;
}

function calculateTotalRisk(patient) {
  const bpRisk = calculateBloodPressureRisk(patient.blood_pressure);
  const tempRisk = calculateTemperatureRisk(patient.temperature);
  const ageRisk = calculateAgeRisk(patient.age);
  
  return bpRisk + tempRisk + ageRisk;
}

function hasDataQualityIssues(patient) {
  // Check for BP issues
  let bpValid = true;
  if (!patient.blood_pressure || typeof patient.blood_pressure !== 'string' || !patient.blood_pressure.includes('/')) {
    bpValid = false;
  } else {
    const parts = patient.blood_pressure.split('/');
    if (parts.length !== 2 || 
        !parts[0].match(/\d+/) || 
        !parts[1].match(/\d+/)) {
      bpValid = false;
    }
  }
  
  // Check for temperature issues
  let tempValid = true;
  if (patient.temperature === undefined || patient.temperature === null) {
    tempValid = false;
  } else {
    const tempStr = String(patient.temperature).replace(/[^0-9.]/g, '');
    const tempValue = parseFloat(tempStr);
    if (isNaN(tempValue)) {
      tempValid = false;
    }
  }
  
  // Check for age issues
  let ageValid = true;
  if (patient.age === undefined || patient.age === null) {
    ageValid = false;
  } else if (typeof patient.age === 'string') {
    const match = patient.age.match(/\d+/);
    if (!match) {
      ageValid = false;
    }
  } else if (typeof patient.age === 'number') {
    if (isNaN(patient.age)) {
      ageValid = false;
    }
  } else {
    ageValid = false;
  }
  
  return !bpValid || !tempValid || !ageValid;
}

function hasFever(patient) {
  if (patient.temperature === undefined || patient.temperature === null) {
    return false;
  }
  
  // Handle string temperatures (e.g., "98.6F" or "37C")
  let tempStr = String(patient.temperature).replace(/[^0-9.]/g, '');
  const temp = parseFloat(tempStr);
  
  if (isNaN(temp)) return false;
  return temp >= 99.6;
}

// API request with retry logic
async function makeRequest(url, config = {}) {
  config = { method: 'GET', ...config };
  let retries = 0;
  
  while (retries < MAX_RETRIES) {
    try {
      const response = await axios({
        ...config,
        url,
        headers: {
          ...config.headers,
          'x-api-key': API_KEY
        }
      });
      
      return response.data;
    } catch (error) {
      retries++;
      
      // Handle rate limiting (429) or server errors (500, 503)
      if (error.response && (error.response.status === 429 || error.response.status >= 500)) {
        console.log(`Request failed (${error.response.status}). Retrying ${retries}/${MAX_RETRIES}...`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY * retries));
      } else {
        throw error;
      }
    }
  }
  
  throw new Error(`Failed after ${MAX_RETRIES} retries`);
}

// Fetch all patients with pagination
async function fetchAllPatients() {
  const allPatients = [];
  let currentPage = 1;
  let hasNext = true;
  const limit = 20; // Maximum allowed by API
  
  while (hasNext) {
    try {
      console.log(`Fetching page ${currentPage}...`);
      const response = await makeRequest(`${BASE_URL}/patients?page=${currentPage}&limit=${limit}`);
      
      // Handle different response formats
      if (response.data && Array.isArray(response.data)) {
        allPatients.push(...response.data);
      } else if (response.data && typeof response.data === 'object') {
        // Handle case where data might be nested differently
        const patients = Array.isArray(response.data.patients) ? response.data.patients : 
                        Array.isArray(response.data.data) ? response.data.data : [];
        allPatients.push(...patients);
      }
      
      // Handle different pagination response formats
      if (response.pagination && typeof response.pagination.hasNext === 'boolean') {
        hasNext = response.pagination.hasNext;
      } else if (response.pagination && response.pagination.totalPages) {
        hasNext = currentPage < response.pagination.totalPages;
      } else if (response.metadata && response.metadata.hasMorePages) {
        hasNext = response.metadata.hasMorePages;
      } else {
        // If we can't determine pagination, stop after a reasonable number of pages
        hasNext = currentPage < 15 && allPatients.length > 0;
      }
      currentPage++;
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      console.error('Error fetching patients:', error.message);
      break;
    }
  }
  
  return allPatients;
}

// Process patients and generate alert lists
async function processPatients() {
  try {
    const patients = await fetchAllPatients();
    console.log(`Total patients fetched: ${patients.length}`);
    
    const highRiskPatients = [];
    const feverPatients = [];
    const dataQualityIssues = [];
    
    // Debug information
    const debugInfo = {
      highRisk: [],
      fever: [],
      dataQuality: []
    };
    
    patients.forEach(patient => {
      // Check for data quality issues first
      const hasQualityIssues = hasDataQualityIssues(patient);
      if (hasQualityIssues) {
        dataQualityIssues.push(patient.patient_id);
        debugInfo.dataQuality.push({
          id: patient.patient_id,
          bp: patient.blood_pressure,
          temp: patient.temperature,
          age: patient.age
        });
      }
      
      // Check for fever
      if (hasFever(patient)) {
        feverPatients.push(patient.patient_id);
        debugInfo.fever.push({
          id: patient.patient_id,
          temp: patient.temperature
        });
      }
      
      // Calculate risk score
      const riskScore = calculateTotalRisk(patient);
      if (riskScore >= 4) {
        highRiskPatients.push(patient.patient_id);
        debugInfo.highRisk.push({
          id: patient.patient_id,
          bp: patient.blood_pressure,
          bpRisk: calculateBloodPressureRisk(patient.blood_pressure),
          temp: patient.temperature,
          tempRisk: calculateTemperatureRisk(patient.temperature),
          age: patient.age,
          ageRisk: calculateAgeRisk(patient.age),
          totalRisk: riskScore
        });
      }
    });
    
    // Log debug information
    console.log(`High Risk Patients (${debugInfo.highRisk.length}):`);
    debugInfo.highRisk.forEach(info => {
      console.log(`${info.id}: BP=${info.bp}(${info.bpRisk}), Temp=${info.temp}(${info.tempRisk}), Age=${info.age}(${info.ageRisk}), Total=${info.totalRisk}`);
    });
    
    console.log(`\nFever Patients (${debugInfo.fever.length}):`);
    debugInfo.fever.forEach(info => {
      console.log(`${info.id}: Temp=${info.temp}`);
    });
    
    console.log(`\nData Quality Issues (${debugInfo.dataQuality.length}):`);
    debugInfo.dataQuality.forEach(info => {
      console.log(`${info.id}: BP=${info.bp}, Temp=${info.temp}, Age=${info.age}`);
    });
    
    return {
      high_risk_patients: highRiskPatients,
      fever_patients: feverPatients,
      data_quality_issues: dataQualityIssues
    };
  } catch (error) {
    console.error('Error processing patients:', error);
    throw error;
  }
}

// Submit assessment results
async function submitAssessment(results) {
  try {
    const response = await makeRequest(`${BASE_URL}/submit-assessment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      data: results
    });
    
    return response;
  } catch (error) {
    console.error('Error submitting assessment:', error);
    throw error;
  }
}

// Main function
async function main() {
  try {
    console.log('Starting healthcare API assessment...');
    
    // Process patients and generate alert lists
    const results = await processPatients();
    
    console.log('\nResults:');
    console.log('High Risk Patients:', results.high_risk_patients.length);
    console.log('Fever Patients:', results.fever_patients.length);
    console.log('Data Quality Issues:', results.data_quality_issues.length);
    
    // Submit assessment
    console.log('\nSubmitting assessment...');
    const submissionResult = await submitAssessment(results);
    
    console.log('Submission result:');
    console.log(JSON.stringify(submissionResult, null, 2));
  } catch (error) {
    console.error('Assessment failed:', error);
  }
}

// Run the assessment
main();