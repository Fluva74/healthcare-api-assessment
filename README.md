# Healthcare API Assessment

This project implements a solution for the DemoMed Healthcare API assessment, which includes:

1. Fetching patient data from the API with proper pagination and retry logic
2. Implementing a risk scoring system based on blood pressure, temperature, and age
3. Generating alert lists for high-risk patients, patients with fever, and data quality issues
4. Submitting the results to the assessment API

## Setup

1. Install dependencies:
```
npm install
```

2. Run the assessment:
```
npm start
```

## Implementation Details

The solution handles:
- API rate limiting with exponential backoff
- Intermittent failures with retry logic
- Pagination to fetch all patients
- Inconsistent data formats and missing fields
- Risk scoring according to the specified criteria

## Risk Scoring Logic

- **Blood Pressure Risk**:
  - Normal (Systolic <120 AND Diastolic <80): 1 point
  - Elevated (Systolic 120‑129 AND Diastolic <80): 2 points
  - Stage 1 (Systolic 130‑139 OR Diastolic 80‑89): 3 points
  - Stage 2 (Systolic ≥140 OR Diastolic ≥90): 4 points

- **Temperature Risk**:
  - Normal (≤99.5°F): 0 points
  - Low Fever (99.6-100.9°F): 1 point
  - High Fever (≥101.0°F): 2 points

- **Age Risk**:
  - Under 40 (<40 years): 1 point
  - 40-65 (40-65 years, inclusive): 1 point
  - Over 65 (>65 years): 2 points

Total Risk Score = BP Score + Temperature Score + Age Score
