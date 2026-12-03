-- Default tracked Indian cities. Safe to run repeatedly.
INSERT INTO locations (name, state, latitude, longitude) VALUES
    ('Bhopal',    'Madhya Pradesh', 23.25990, 77.41260),
    ('Indore',    'Madhya Pradesh', 22.71960, 75.85770),
    ('Delhi',     'Delhi',          28.61390, 77.20900),
    ('Mumbai',    'Maharashtra',    19.07600, 72.87770),
    ('Bengaluru', 'Karnataka',      12.97160, 77.59460),
    ('Chennai',   'Tamil Nadu',     13.08270, 80.27070),
    ('Kolkata',   'West Bengal',    22.57260, 88.36390),
    ('Hyderabad', 'Telangana',      17.38500, 78.48670),
    ('Pune',      'Maharashtra',    18.52040, 73.85670),
    ('Lucknow',   'Uttar Pradesh',  26.84670, 80.94620)
ON CONFLICT (latitude, longitude) DO NOTHING;
