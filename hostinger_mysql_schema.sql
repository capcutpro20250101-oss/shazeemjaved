-- ====================================================================
-- SHAZEEM JAVED PORTFOLIO — HOSTINGER MYSQL SCHEMA
-- Database: u404375720_portfolio
-- Note: server/index.js also creates these tables automatically on startup.
-- ====================================================================

CREATE TABLE IF NOT EXISTS portfolio_items (
    id VARCHAR(36) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category ENUM('ai-video', 'video', 'website', 'project') NOT NULL DEFAULT 'project',
    description TEXT NOT NULL,
    video_url TEXT NULL,
    website_url TEXT NULL,
    thumbnail_url TEXT NULL,
    tags JSON NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS contact_messages (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

