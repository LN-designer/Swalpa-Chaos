'use strict';
const STATUSES = ['received', 'contacted', 'payment_pending', 'payment_received', 'confirmed', 'cancelled'];
const STATUS_LABEL = {
  received: 'Registration Received',
  contacted: 'Customer Contacted',
  payment_pending: 'Payment Pending',
  payment_received: 'Payment Received',
  confirmed: 'Booking Confirmed',
  cancelled: 'Cancelled'
};
const RESIDENCY = ['visiting', 'temporary', 'local'];
const RESIDENCY_LABEL = { visiting: 'Visiting Bengaluru', temporary: 'Living here temporarily', local: 'Local resident' };
const FOOD = ['veg', 'nonveg'];
const FOOD_LABEL = { veg: 'Veg', nonveg: 'Non-veg' };
const HEARD = ['Instagram', 'A friend', 'WhatsApp', 'Hotel or hostel', 'A host or partner', 'Search', 'Other'];
const INTERESTS = ['Food and cooking', 'Live music', 'Board games', 'Travel stories', 'Art and design', 'Film', 'Books', 'Tech and startups', 'Dance', 'Outdoors', 'Languages', 'Wellness'];
const ID_TYPES = ['aadhaar', 'pan', 'driving_licence', 'passport'];
const ID_LABEL = { aadhaar: 'Aadhaar card', pan: 'PAN card', driving_licence: 'Driving licence', passport: 'Passport' };
const ID_BACK_OPTIONAL = ['pan']; // a PAN card has nothing printed on the back
const ID_MAX_BYTES = 2.5 * 1024 * 1024, ID_MIN_BYTES = 1500;
module.exports = { ID_TYPES, ID_LABEL, ID_BACK_OPTIONAL, ID_MAX_BYTES, ID_MIN_BYTES, STATUSES, STATUS_LABEL, RESIDENCY, RESIDENCY_LABEL, FOOD, FOOD_LABEL, HEARD, INTERESTS };
