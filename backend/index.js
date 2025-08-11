const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Update these with your actual PostgreSQL DB credentials
const pool = new Pool({
  host: 'localhost',
  user: 'postgres', // your postgres username
  password: '1234', // your postgres password
  database: 'Macromed', // your postgres database name
  port: 5432, // default PostgreSQL port
});

pool.connect((err, client, release) => {
  if (err) {
    console.error('DB connection error:', err);
  } else {
    console.log('Connected to PostgreSQL');
    release();
  }
});

// Top selling products
app.get('/top-products', (req, res) => {
  const sql = `
    SELECT p.product_id, p.product_name, p.image_url, COALESCE(SUM(i.quantity), 0) as sales_count
    FROM products p
    JOIN interactions i ON p.product_id = i.product_id
    WHERE i.interaction_type = 'purchase'
    GROUP BY p.product_id, p.product_name, p.image_url
    ORDER BY sales_count DESC
    LIMIT 100;
  `;
  pool.query(sql, (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result.rows);
  });
});

// User trends (pass user_id as query param)
app.get('/user-trends', (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id required' });
  const sql = `
    SELECT i.interaction_type, COUNT(i.interaction_id) as count
    FROM interactions i
    WHERE i.user_id = $1
    GROUP BY i.interaction_type
  `;
  pool.query(sql, [userId], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result.rows);
  });
});

// User purchases (products bought by user)
app.get('/user-purchases', (req, res) => {
  const userId = req.query.user_id;
  if (!userId) return res.status(400).json({ error: 'user_id required' });
  const sql = `
    SELECT p.product_id, p.product_name, p.image_url, COALESCE(SUM(i.quantity), 0) as purchase_count, MAX(i.timestamp) as timestamp
    FROM products p
    JOIN interactions i ON p.product_id = i.product_id
    WHERE i.user_id = $1 AND i.interaction_type = 'purchase'
    GROUP BY p.product_id, p.product_name, p.image_url
    ORDER BY purchase_count DESC
  `;
  pool.query(sql, [userId], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result.rows);
  });
});

// Product trends (for graph)
app.get('/product-trends', (req, res) => {
  const sql = `
    SELECT p.product_id, p.product_name, p.image_url, COALESCE(SUM(i.quantity), 0) AS purchase_count
    FROM products p
    JOIN interactions i ON p.product_id = i.product_id
    WHERE i.interaction_type = 'purchase'
    GROUP BY p.product_id, p.product_name, p.image_url
    ORDER BY purchase_count DESC;
  `;
  pool.query(sql, (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result.rows);
  });
});

// All products
app.get('/all-products', (req, res) => {
  const sql = 'SELECT * FROM products ORDER BY product_id';
  pool.query(sql, (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result.rows);
  });
});

// Weight management endpoints
app.get('/api/weights', (req, res) => {
  try {
    // Read weight limits from config file
    const limitsPath = path.join(__dirname, '..', 'config', 'weight_limits.json');
    const limits = JSON.parse(fs.readFileSync(limitsPath, 'utf8'));
    
    const weightTypes = [
      'dynamic_history',
      'product_to_product', 
      'static_history',
      'interaction',
      'config'
    ];
    
    res.json({
      weight_types: weightTypes,
      limits: limits
    });
  } catch (error) {
    console.error('Error reading weight limits:', error);
    res.status(500).json({ error: 'Failed to read weight configuration' });
  }
});

app.get('/api/weights/:type', (req, res) => {
  const type = req.params.type;
  
  try {
    let filePath;
    if (type === 'config') {
      filePath = path.join(__dirname, '..', 'config', 'config.json');
    } else {
      filePath = path.join(__dirname, '..', 'config', `${type}_weights.json`);
    }
    
    if (fs.existsSync(filePath)) {
      const weights = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      res.json(weights);
    } else {
      res.status(404).json({ error: 'Weight type not found' });
    }
  } catch (error) {
    console.error(`Error reading weights for ${type}:`, error);
    res.status(500).json({ error: 'Failed to read weights' });
  }
});

app.put('/api/weights/:type', (req, res) => {
  const type = req.params.type;
  const weights = req.body;
  
  try {
    let filePath;
    if (type === 'config') {
      filePath = path.join(__dirname, '..', 'config', 'config.json');
    } else {
      filePath = path.join(__dirname, '..', 'config', `${type}_weights.json`);
    }
    
    // Write the updated weights back to the file
    fs.writeFileSync(filePath, JSON.stringify(weights, null, 2));
    
    console.log(`Updated weights for ${type}:`, weights);
    
    res.json({ 
      message: 'Weights updated successfully',
      type: type,
      weights: weights
    });
  } catch (error) {
    console.error(`Error updating weights for ${type}:`, error);
    res.status(500).json({ error: 'Failed to update weights' });
  }
});

app.listen(4001, () => {
  console.log('Backend running on http://localhost:4001');
}); 