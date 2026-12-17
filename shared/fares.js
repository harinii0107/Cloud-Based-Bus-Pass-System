export const ROUTES = [
  { id: "metro-loop", from: "Central Terminal", to: "Tech Park", distance: 18, baseFare: 55, duration: "42 min" },
  { id: "airport-link", from: "City Center", to: "Airport", distance: 32, baseFare: 95, duration: "58 min" },
  { id: "college-express", from: "North Campus", to: "Railway Station", distance: 14, baseFare: 40, duration: "35 min" },
  { id: "suburban-pass", from: "Old Market", to: "Green Valley", distance: 25, baseFare: 70, duration: "51 min" },
];
export const PASS_TYPES = {
  oneWay: { label: "One Way", multiplier: 1, days: 1 },
  weekly: { label: "Weekly Pass", multiplier: 5.5, days: 7 },
  monthly: { label: "Monthly Pass", multiplier: 18, days: 30 },
  student: { label: "Student One Way", multiplier: 0.7, days: 1 },
};
export const fareFor = (route, type) => Math.round(route.baseFare * PASS_TYPES[type].multiplier);
export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
