-- Each relationship is enforced by a foreign key. Trip-scoped references
-- (e.g. entries to items) additionally require an ownership check in Java.
CREATE TABLE users (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(60) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE trips (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    title VARCHAR(120) NOT NULL,
    summary VARCHAR(500),
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    cover_photo_id BIGINT,
    budget_amount DECIMAL(12,2),
    budget_currency CHAR(3) NOT NULL DEFAULT 'CNY',
    version BIGINT NOT NULL DEFAULT 1,
    deleted_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (user_id) REFERENCES users(id),
    CHECK (start_date <= end_date),
    CHECK (budget_amount >= 0),
    CHECK (status IN ('DRAFT','PLANNED','ONGOING','COMPLETED')),
    INDEX (user_id, deleted_at, start_date DESC, id),
    INDEX (user_id, status, deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE trip_destinations (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_id BIGINT NOT NULL,
    name VARCHAR(120) NOT NULL,
    country_region VARCHAR(120),
    sequence_no INT NOT NULL,
    start_date DATE,
    end_date DATE,
    latitude DECIMAL(9,6),
    longitude DECIMAL(10,6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_id) REFERENCES trips(id),
    CHECK (sequence_no >= 0),
    CHECK ((start_date IS NULL AND end_date IS NULL) OR
           (start_date IS NOT NULL AND end_date IS NOT NULL AND start_date <= end_date)),
    CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL
           AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)),
    UNIQUE (trip_id, sequence_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE trip_days (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_id BIGINT NOT NULL,
    trip_date DATE NOT NULL,
    title VARCHAR(120),
    note VARCHAR(1000),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_id) REFERENCES trips(id),
    UNIQUE (trip_id, trip_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE itinerary_items (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_day_id BIGINT NOT NULL,
    title VARCHAR(160) NOT NULL,
    description VARCHAR(1000),
    location_name VARCHAR(200),
    start_time TIME,
    end_time TIME,
    sequence_no INT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PLANNED',
    latitude DECIMAL(9,6),
    longitude DECIMAL(10,6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_day_id) REFERENCES trip_days(id),
    CHECK (sequence_no >= 0),
    CHECK (status IN ('PLANNED','DONE','SKIPPED')),
    CHECK (start_time IS NULL OR end_time IS NULL OR start_time < end_time),
    CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL
           AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)),
    UNIQUE (trip_day_id, sequence_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE travel_entries (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_id BIGINT NOT NULL,
    itinerary_item_id BIGINT,
    entry_date DATE NOT NULL,
    occurred_at DATETIME,
    title VARCHAR(160) NOT NULL,
    body TEXT,
    location_name VARCHAR(200),
    latitude DECIMAL(9,6),
    longitude DECIMAL(10,6),
    deleted_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_id) REFERENCES trips(id),
    FOREIGN KEY (itinerary_item_id) REFERENCES itinerary_items(id),
    CHECK (occurred_at IS NULL OR DATE(occurred_at) = entry_date),
    CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL
           AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)),
    INDEX (trip_id, entry_date, occurred_at, id),
    INDEX (itinerary_item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE photos (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_id BIGINT NOT NULL,
    entry_id BIGINT,
    storage_key VARCHAR(255) NOT NULL UNIQUE,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INT,
    height INT,
    caption VARCHAR(300),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_id) REFERENCES trips(id),
    FOREIGN KEY (entry_id) REFERENCES travel_entries(id),
    CHECK (size_bytes > 0),
    INDEX (trip_id, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE trips ADD FOREIGN KEY (cover_photo_id) REFERENCES photos(id);

CREATE TABLE expenses (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    trip_id BIGINT NOT NULL,
    entry_id BIGINT,
    expense_date DATE NOT NULL,
    category VARCHAR(32) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'CNY',
    note VARCHAR(500),
    deleted_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (trip_id) REFERENCES trips(id),
    FOREIGN KEY (entry_id) REFERENCES travel_entries(id),
    CHECK (amount >= 0),
    CHECK (category IN ('FOOD','TRANSPORT','LODGING','ACTIVITY','SHOPPING','OTHER')),
    INDEX (trip_id, expense_date, deleted_at),
    INDEX (entry_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
