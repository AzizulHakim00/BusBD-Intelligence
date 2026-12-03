ALTER TABLE app_users ADD COLUMN operator_id UUID;
CREATE INDEX idx_user_operator ON app_users(operator_id);
CREATE INDEX idx_booking_trip_status ON bookings(trip_id, status);
CREATE INDEX idx_trip_route_departure ON trips(route_id, departure_time);
CREATE INDEX idx_complaint_email ON complaints(passenger_email);
