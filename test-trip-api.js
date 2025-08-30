#!/usr/bin/env node
/**
 * Test Trip Management API Integration
 */

const axios = require('axios');

const BASE_URL = 'http://localhost:3001/api/v2';

async function testTripAPI() {
  console.log('🧪 Testing Trip Management API Integration...\n');
  
  let authToken = null;
  
  try {
    // Step 1: Register/Login to get auth token
    console.log('1. 🔐 Getting authentication token...');
    const loginResponse = await axios.post(`${BASE_URL}/auth/login`, {
      email: 'test@example.com',
      password: 'Test123!@#'
    });
    
    if (loginResponse.data.success && loginResponse.data.data?.tokens?.access) {
      authToken = loginResponse.data.data.tokens.access;
      console.log('   ✅ Authentication successful');
    } else if (loginResponse.data.success && loginResponse.data.data?.accessToken) {
      authToken = loginResponse.data.data.accessToken;
      console.log('   ✅ Authentication successful (alt format)');
    } else {
      console.log('   ❌ Authentication failed, trying registration...');
      
      // Try registration if login fails
      const registerResponse = await axios.post(`${BASE_URL}/auth/register`, {
        email: 'test@example.com',
        password: 'Test123!@#',
        firstName: 'Test',
        lastName: 'User',
        acceptTerms: true
      });
      
      if (registerResponse.data.success && registerResponse.data.data?.tokens?.access) {
        authToken = registerResponse.data.data.tokens.access;
        console.log('   ✅ Registration successful');
      } else if (registerResponse.data.success && registerResponse.data.data?.accessToken) {
        authToken = registerResponse.data.data.accessToken;
        console.log('   ✅ Registration successful (alt format)');
      } else {
        console.log('   ❌ Both login and registration failed');
        return;
      }
    }
    
  } catch (error) {
    console.log('   ❌ Auth error:', error.response?.data?.error?.message || error.message);
    console.log('   ⚠️  Continuing with mock token test...');
  }

  // Step 2: Test Trips endpoint with authentication
  if (authToken) {
    console.log('\n2. 📋 Testing trips list endpoint...');
    try {
      const tripsResponse = await axios.get(`${BASE_URL}/trips`, {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        }
      });
      
      console.log('   ✅ Trips endpoint accessible');
      console.log('   📊 Response format:', {
        success: tripsResponse.data.success,
        dataType: Array.isArray(tripsResponse.data.data) ? 'array' : typeof tripsResponse.data.data,
        dataCount: Array.isArray(tripsResponse.data.data) ? tripsResponse.data.data.length : 'N/A',
        hasMetadata: !!tripsResponse.data.metadata
      });
      
      if (tripsResponse.data.data?.length > 0) {
        const sampleTrip = tripsResponse.data.data[0];
        console.log('   🎯 Sample trip structure:', {
          id: !!sampleTrip.id,
          name: !!sampleTrip.name,
          destination: !!sampleTrip.destination,
          startDate: !!sampleTrip.startDate,
          endDate: !!sampleTrip.endDate,
          owner: !!sampleTrip.owner
        });
      }
      
    } catch (error) {
      console.log('   ❌ Trips endpoint error:', error.response?.data?.error?.message || error.message);
    }

    // Step 3: Test Create Trip endpoint
    console.log('\n3. ➕ Testing create trip endpoint...');
    try {
      const newTrip = {
        name: 'Test Integration Trip',
        description: 'Testing mobile-backend integration',
        destination: 'Test City',
        startDate: '2025-09-01T10:00:00.000Z',
        endDate: '2025-09-07T18:00:00.000Z',
        budgetAmount: 1000,
        budgetCurrency: 'USD'
      };
      
      const createResponse = await axios.post(`${BASE_URL}/trips`, newTrip, {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        }
      });
      
      console.log('   ✅ Trip creation successful');
      console.log('   🎯 Created trip:', {
        id: createResponse.data.data?.id,
        name: createResponse.data.data?.name,
        status: createResponse.data.data?.status
      });
      
    } catch (error) {
      console.log('   ❌ Create trip error:', error.response?.data?.error?.message || error.message);
      if (error.response?.data?.error?.details) {
        console.log('   📋 Validation details:', error.response.data.error.details);
      }
    }
    
  } else {
    console.log('\n2. ⚠️  Skipping authenticated tests - no token available');
  }

  // Step 4: Test endpoint without authentication
  console.log('\n4. 🔒 Testing trips endpoint without authentication...');
  try {
    await axios.get(`${BASE_URL}/trips`);
    console.log('   ❌ Endpoint should require authentication');
  } catch (error) {
    if (error.response?.status === 401) {
      console.log('   ✅ Properly protected - returns 401 Unauthorized');
    } else {
      console.log('   ⚠️  Unexpected error:', error.response?.data?.error?.message || error.message);
    }
  }

  console.log('\n🏁 Trip API Integration Test Complete');
}

testTripAPI().catch(console.error);