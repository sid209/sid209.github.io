'use strict';

/**
 * Regional directory: Indian states/UTs with their major cities and
 * coordinates, plus the regional RSS feeds we can pull for each.
 *
 * - `hindu` is The Hindu's state edition slug (state-wide news).
 * - each city's `ie` is the Indian Express city edition slug (city news).
 * Coordinates are approximate city centres, good enough for nearest-city
 * matching from a device location (the user can always pick manually).
 */
const STATES = [
  {
    name: 'Andhra Pradesh', hindu: 'andhra-pradesh',
    cities: [
      { name: 'Visakhapatnam', lat: 17.69, lon: 83.22 },
      { name: 'Vijayawada', lat: 16.51, lon: 80.52 },
      { name: 'Tirupati', lat: 13.63, lon: 79.42 },
      { name: 'Rajahmundry', lat: 17.00, lon: 81.80 },
    ],
  },
  {
    name: 'Arunachal Pradesh', hindu: 'arunachal-pradesh',
    cities: [{ name: 'Itanagar', lat: 27.08, lon: 93.60 }],
  },
  {
    name: 'Assam', hindu: 'assam',
    cities: [
      { name: 'Guwahati', lat: 26.14, lon: 91.74, ie: 'guwahati' },
      { name: 'Dibrugarh', lat: 27.47, lon: 94.91 },
      { name: 'Silchar', lat: 24.83, lon: 92.78 },
    ],
  },
  {
    name: 'Bihar', hindu: 'bihar',
    cities: [
      { name: 'Patna', lat: 25.59, lon: 85.14, ie: 'patna' },
      { name: 'Gaya', lat: 24.79, lon: 84.99 },
      { name: 'Muzaffarpur', lat: 26.12, lon: 85.39 },
    ],
  },
  {
    name: 'Chhattisgarh', hindu: 'chhattisgarh',
    cities: [
      { name: 'Raipur', lat: 21.25, lon: 81.63 },
      { name: 'Bilaspur', lat: 22.08, lon: 82.15 },
      { name: 'Bhilai', lat: 21.19, lon: 81.35 },
    ],
  },
  {
    name: 'Goa', hindu: 'goa',
    cities: [
      { name: 'Panaji', lat: 15.49, lon: 73.83 },
      { name: 'Margao', lat: 15.28, lon: 73.96 },
    ],
  },
  {
    name: 'Gujarat', hindu: 'gujarat',
    cities: [
      { name: 'Ahmedabad', lat: 23.02, lon: 72.57, ie: 'ahmedabad' },
      { name: 'Surat', lat: 21.17, lon: 72.83, ie: 'surat' },
      { name: 'Vadodara', lat: 22.31, lon: 73.18 },
      { name: 'Rajkot', lat: 22.30, lon: 70.80 },
    ],
  },
  {
    name: 'Haryana', hindu: 'haryana',
    cities: [
      { name: 'Gurugram', lat: 28.46, lon: 77.03 },
      { name: 'Faridabad', lat: 28.41, lon: 77.31 },
      { name: 'Panchkula', lat: 30.69, lon: 76.85 },
    ],
  },
  {
    name: 'Himachal Pradesh', hindu: 'himachal-pradesh',
    cities: [
      { name: 'Shimla', lat: 31.10, lon: 77.17, ie: 'shimla' },
      { name: 'Dharamshala', lat: 32.22, lon: 76.32 },
      { name: 'Mandi', lat: 31.71, lon: 76.93 },
    ],
  },
  {
    name: 'Jharkhand', hindu: 'jharkhand',
    cities: [
      { name: 'Ranchi', lat: 23.36, lon: 85.33 },
      { name: 'Jamshedpur', lat: 22.80, lon: 86.18 },
      { name: 'Dhanbad', lat: 23.79, lon: 86.43 },
    ],
  },
  {
    name: 'Karnataka', hindu: 'karnataka',
    cities: [
      { name: 'Bengaluru', lat: 12.97, lon: 77.59, ie: 'bangalore' },
      { name: 'Mysuru', lat: 12.30, lon: 76.65, ie: 'mysuru' },
      { name: 'Mangaluru', lat: 12.91, lon: 74.86, ie: 'mangaluru' },
      { name: 'Hubballi', lat: 15.36, lon: 75.12 },
    ],
  },
  {
    name: 'Kerala', hindu: 'kerala',
    cities: [
      { name: 'Thiruvananthapuram', lat: 8.52, lon: 76.94, ie: 'thiruvananthapuram' },
      { name: 'Kochi', lat: 9.93, lon: 76.26 },
      { name: 'Kozhikode', lat: 11.25, lon: 75.78 },
      { name: 'Thrissur', lat: 10.53, lon: 76.21 },
    ],
  },
  {
    name: 'Madhya Pradesh', hindu: 'madhya-pradesh',
    cities: [
      { name: 'Bhopal', lat: 23.26, lon: 77.41, ie: 'bhopal' },
      { name: 'Indore', lat: 22.72, lon: 75.86 },
      { name: 'Gwalior', lat: 26.22, lon: 78.18 },
      { name: 'Jabalpur', lat: 23.18, lon: 79.99 },
    ],
  },
  {
    name: 'Maharashtra', hindu: 'maharashtra',
    cities: [
      { name: 'Mumbai', lat: 19.08, lon: 72.88, ie: 'mumbai' },
      { name: 'Pune', lat: 18.52, lon: 73.86, ie: 'pune' },
      { name: 'Nagpur', lat: 21.15, lon: 79.09, ie: 'nagpur' },
      { name: 'Nashik', lat: 20.01, lon: 73.79 },
      { name: 'Chhatrapati Sambhajinagar', lat: 19.88, lon: 75.34 },
    ],
  },
  {
    name: 'Manipur', hindu: 'manipur',
    cities: [{ name: 'Imphal', lat: 24.82, lon: 93.94 }],
  },
  {
    name: 'Meghalaya', hindu: 'meghalaya',
    cities: [{ name: 'Shillong', lat: 25.58, lon: 91.89 }],
  },
  {
    name: 'Mizoram', hindu: 'mizoram',
    cities: [{ name: 'Aizawl', lat: 23.73, lon: 92.72 }],
  },
  {
    name: 'Nagaland', hindu: 'nagaland',
    cities: [
      { name: 'Kohima', lat: 25.67, lon: 94.11 },
      { name: 'Dimapur', lat: 25.90, lon: 93.72 },
    ],
  },
  {
    name: 'Odisha', hindu: 'odisha',
    cities: [
      { name: 'Bhubaneswar', lat: 20.30, lon: 85.82, ie: 'bhubaneswar' },
      { name: 'Cuttack', lat: 20.46, lon: 85.88 },
      { name: 'Rourkela', lat: 22.26, lon: 84.85 },
      { name: 'Sambalpur', lat: 21.47, lon: 83.98 },
    ],
  },
  {
    name: 'Punjab', hindu: 'punjab',
    cities: [
      { name: 'Amritsar', lat: 31.63, lon: 74.87, ie: 'amritsar' },
      { name: 'Ludhiana', lat: 30.90, lon: 75.86, ie: 'ludhiana' },
      { name: 'Jalandhar', lat: 31.33, lon: 75.58 },
      { name: 'Mohali', lat: 30.70, lon: 76.72 },
    ],
  },
  {
    name: 'Rajasthan', hindu: 'rajasthan',
    cities: [
      { name: 'Jaipur', lat: 26.91, lon: 75.79, ie: 'jaipur' },
      { name: 'Jodhpur', lat: 26.24, lon: 73.02 },
      { name: 'Udaipur', lat: 24.58, lon: 73.68 },
      { name: 'Kota', lat: 25.21, lon: 75.86 },
    ],
  },
  {
    name: 'Sikkim', hindu: 'sikkim',
    cities: [{ name: 'Gangtok', lat: 27.34, lon: 88.61 }],
  },
  {
    name: 'Tamil Nadu', hindu: 'tamil-nadu',
    cities: [
      { name: 'Chennai', lat: 13.08, lon: 80.27, ie: 'chennai' },
      { name: 'Coimbatore', lat: 11.02, lon: 76.96 },
      { name: 'Madurai', lat: 9.92, lon: 78.12 },
      { name: 'Tiruchirappalli', lat: 10.79, lon: 78.70 },
    ],
  },
  {
    name: 'Telangana', hindu: 'telangana',
    cities: [
      { name: 'Hyderabad', lat: 17.38, lon: 78.49, ie: 'hyderabad' },
      { name: 'Warangal', lat: 17.97, lon: 79.59 },
      { name: 'Nizamabad', lat: 18.67, lon: 78.09 },
    ],
  },
  {
    name: 'Tripura', hindu: 'tripura',
    cities: [{ name: 'Agartala', lat: 23.83, lon: 91.28 }],
  },
  {
    name: 'Uttar Pradesh', hindu: 'uttar-pradesh',
    cities: [
      { name: 'Lucknow', lat: 26.85, lon: 80.95, ie: 'lucknow' },
      { name: 'Kanpur', lat: 26.45, lon: 80.33 },
      { name: 'Varanasi', lat: 25.32, lon: 82.97 },
      { name: 'Agra', lat: 27.18, lon: 78.02 },
      { name: 'Noida', lat: 28.57, lon: 77.32 },
      { name: 'Prayagraj', lat: 25.44, lon: 81.84 },
      { name: 'Gorakhpur', lat: 26.76, lon: 83.37 },
    ],
  },
  {
    name: 'Uttarakhand', hindu: 'uttarakhand',
    cities: [
      { name: 'Dehradun', lat: 30.32, lon: 78.03 },
      { name: 'Haridwar', lat: 29.95, lon: 78.16 },
      { name: 'Nainital', lat: 29.39, lon: 79.45 },
    ],
  },
  {
    name: 'West Bengal', hindu: 'west-bengal',
    cities: [
      { name: 'Kolkata', lat: 22.57, lon: 88.36, ie: 'kolkata' },
      { name: 'Siliguri', lat: 26.73, lon: 88.40 },
      { name: 'Durgapur', lat: 23.52, lon: 87.31 },
    ],
  },

  // ---- Union territories -------------------------------------------------
  {
    name: 'Andaman and Nicobar Islands', hindu: 'andaman-and-nicobar-islands',
    cities: [{ name: 'Port Blair', lat: 11.62, lon: 92.73 }],
  },
  {
    name: 'Chandigarh', hindu: 'chandigarh',
    cities: [{ name: 'Chandigarh', lat: 30.73, lon: 76.78, ie: 'chandigarh' }],
  },
  {
    name: 'Dadra and Nagar Haveli and Daman and Diu', hindu: null,
    cities: [
      { name: 'Silvassa', lat: 20.27, lon: 73.02 },
      { name: 'Daman', lat: 20.42, lon: 72.83 },
    ],
  },
  {
    name: 'Delhi', hindu: null,
    cities: [{ name: 'New Delhi', lat: 28.61, lon: 77.21, ie: 'delhi' }],
  },
  {
    name: 'Jammu and Kashmir', hindu: 'jammu-and-kashmir',
    cities: [
      { name: 'Srinagar', lat: 34.08, lon: 74.80 },
      { name: 'Jammu', lat: 32.73, lon: 74.87 },
    ],
  },
  {
    name: 'Ladakh', hindu: null,
    cities: [{ name: 'Leh', lat: 34.16, lon: 77.58 }],
  },
  {
    name: 'Lakshadweep', hindu: null,
    cities: [{ name: 'Kavaratti', lat: 10.57, lon: 72.64 }],
  },
  {
    name: 'Puducherry', hindu: null,
    cities: [
      { name: 'Puducherry', lat: 11.94, lon: 79.83 },
      { name: 'Karaikal', lat: 10.93, lon: 79.84 },
    ],
  },
];

const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** State and city whose centre is closest to the given coordinates. */
function nearestRegion(lat, lon) {
  let best = null;
  for (const state of STATES) {
    for (const city of state.cities) {
      const distanceKm = haversineKm(lat, lon, city.lat, city.lon);
      if (!best || distanceKm < best.distanceKm) {
        best = { state: state.name, city: city.name, distanceKm };
      }
    }
  }
  return best;
}

function getRegion(stateName, cityName) {
  const state = STATES.find((s) => s.name.toLowerCase() === String(stateName || '').toLowerCase());
  if (!state) return null;
  const city = cityName
    ? state.cities.find((c) => c.name.toLowerCase() === String(cityName).toLowerCase())
    : state.cities[0];
  if (!city) return null;
  return { state, city };
}

/** Public directory for the pickers. */
function listRegions() {
  return STATES.map((s) => ({
    name: s.name,
    cities: s.cities.map((c) => c.name),
  }));
}

module.exports = { STATES, nearestRegion, getRegion, listRegions };
