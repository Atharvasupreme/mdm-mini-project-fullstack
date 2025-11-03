const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid'); 
const app = express();
const PORT = 3000;

// ------------------------------------
// --- DATABASE CONFIGURATION ---
// ------------------------------------

// !! IMPORTANT: REPLACE WITH YOUR ACTUAL MONGODB URI !!
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/lab_inventory_db'; 

mongoose.connect(MONGO_URI)
    .then(() => console.log('[DB_CONN] MongoDB connected successfully.'))
    .catch(err => {
        console.error('[DB_ERROR] MongoDB connection failed:', err.message);
        process.exit(1);
    });

// ------------------------------------
// --- MONGOOSE SCHEMAS ---
// ------------------------------------

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true }
});
const User = mongoose.model('User', userSchema);

const itemSchema = new mongoose.Schema({
    id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0.01 },
    quantity: { type: Number, required: true, min: 0 },
    initialQuantity: { type: Number, required: true, min: 0 }
});
const Item = mongoose.model('Item', itemSchema);

// ------------------------------------
// --- INITIAL DATA SETUP ---
// ------------------------------------

async function setupInitialData() {
    try {
        const userCount = await User.countDocuments();
        if (userCount === 0) {
            const hashedPassword = await bcrypt.hash('password123', 10);
            await User.create({
                username: 'manager',
                email: 'manager@lab.com',
                password: hashedPassword
            });
            console.log('[DB_INIT] Default user created.');
        }

        const itemCount = await Item.countDocuments();
        if (itemCount === 0) {
            const initialItems = [
                { id: 'ITM100', name: 'Oscilloscope Probe', unitPrice: 1250.00, quantity: 5, initialQuantity: 10 },
                { id: 'ITM101', name: 'Breadboard (Large)', unitPrice: 250.50, quantity: 45, initialQuantity: 45 },
                { id: 'ITM102', name: 'Power Supply Cable', unitPrice: 80.00, quantity: 0, initialQuantity: 10 }, 
                { id: 'ITM103', name: 'LED Pack (100pcs)', unitPrice: 35.00, quantity: 7, initialQuantity: 20 }, 
                { id: 'ITM104', name: 'Digital Storage Oscilloscope', unitPrice: 35000.00, quantity: 1, initialQuantity: 1 }, 
            ];
            await Item.insertMany(initialItems);
            console.log('[DB_INIT] Initial inventory items inserted.');
        }
    } catch (error) {
        console.error('[DB_INIT_ERROR] Failed to set up initial data:', error);
    }
}
setupInitialData();

// ------------------------------------
// --- MIDDLEWARE & AUTH CONFIGURATION ---
// ------------------------------------

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname))); 

const activeTokens = new Map(); 

async function requireAuth(req, res, next) {
    const token = req.headers['authorization']; 
    if (token && activeTokens.has(token)) {
        req.user = activeTokens.get(token); 
        next(); 
    } else {
        res.status(401).json({ message: 'Authentication required or session expired.' });
    }
}

// --- VALIDATION FUNCTIONS ---
function validateItemInput(name, unitPrice) {
    const errors = [];
    if (!name || name.length < 3) { errors.push("Item Name must be at least 3 characters."); }
    if (isNaN(unitPrice) || unitPrice <= 0) { errors.push("Unit Price must be a positive number."); }
    return errors.length > 0 ? errors.join('; ') : null;
}

function validateRegistrationInput(username, email, password) {
    const errors = [];
    if (!username || username.length < 4) errors.push("Username must be at least 4 characters.");
    if (!password || password.length < 6) errors.push("Password must be at least 6 characters.");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Invalid Email format.");
    return errors.length > 0 ? errors.join('; ') : null;
}


// ------------------------------------
// --- USER AUTHENTICATION ENDPOINTS ---
// ------------------------------------

app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;
    
    const validationError = validateRegistrationInput(username, email, password);
    if (validationError) {
        return res.status(400).json({ message: `Registration Failed: ${validationError}` });
    }

    try {
        const existingUser = await User.findOne({ $or: [{ username }, { email }] });
        if (existingUser) {
            return res.status(409).json({ message: 'Username or email is already in use.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        await User.create({ username, email, password: hashedPassword });
        
        res.status(201).json({ message: 'User registered successfully.' });
    } catch (error) {
        res.status(500).json({ message: 'Server error during registration.' });
    }
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    
    try {
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(401).json({ message: 'Invalid username or password.' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid username or password.' });
        }

        const token = uuidv4(); 
        activeTokens.set(token, user.username);
        
        res.json({ message: 'Login successful', token: token });
    } catch (error) {
        res.status(500).json({ message: 'Server error during login.' });
    }
});


// ------------------------------------
// --- INVENTORY API ENDPOINTS (Require Auth) ---
// ------------------------------------

app.get('/api/items', requireAuth, async (req, res) => {
    try {
        const items = await Item.find({}).sort({ id: 1 });
        res.json(items);
    } catch (error) {
        res.status(500).json({ message: 'Failed to retrieve inventory.' });
    }
});

app.post('/api/items', requireAuth, async (req, res) => {
    const { name, unitPrice, quantity } = req.body;
    
    const validationError = validateItemInput(name, unitPrice);
    if (validationError || quantity < 1) {
        return res.status(400).json({ message: `Validation Failed: ${validationError || 'Quantity must be at least 1.'}` });
    }

    try {
        const lastItem = await Item.findOne().sort({ id: -1 });
        const nextIdNum = lastItem ? parseInt(lastItem.id.replace('ITM', '')) + 1 : 100;
        const newId = `ITM${nextIdNum}`;

        const newItem = new Item({
            id: newId,
            name,
            unitPrice: parseFloat(unitPrice),
            quantity: parseInt(quantity),
            initialQuantity: parseInt(quantity)
        });

        await newItem.save();
        res.status(201).json(newItem);
    } catch (error) {
        res.status(500).json({ message: 'Failed to create item.' });
    }
});

app.put('/api/items/:id', requireAuth, async (req, res) => {
    const itemId = req.params.id;
    const { name, unitPrice } = req.body;

    const validationError = validateItemInput(name, unitPrice);
    if (validationError) {
        return res.status(400).json({ message: `Validation Failed: ${validationError}` });
    }

    try {
        const updatedItem = await Item.findOneAndUpdate(
            { id: itemId },
            { name, unitPrice: parseFloat(unitPrice) },
            { new: true }
        );

        if (!updatedItem) {
            return res.status(404).json({ message: 'Item not found.' });
        }
        res.json(updatedItem);
    } catch (error) {
        res.status(500).json({ message: 'Failed to update item.' });
    }
});

app.patch('/api/items/:id/stock', requireAuth, async (req, res) => {
    const itemId = req.params.id;
    const { action } = req.body;

    try {
        const item = await Item.findOne({ id: itemId });
        if (!item) {
            return res.status(404).json({ message: 'Item not found.' });
        }

        if (action === 'add') {
            item.quantity += 1;
            item.initialQuantity += 1;
        } else if (action === 'remove') {
            if (item.quantity <= 0) {
                return res.status(400).json({ message: 'Cannot remove stock: quantity is already zero.' });
            }
            item.quantity -= 1;
        } else {
            return res.status(400).json({ message: 'Invalid stock action.' });
        }
        
        await item.save();
        res.json(item);
    } catch (error) {
        res.status(500).json({ message: 'Failed to update stock.' });
    }
});

app.delete('/api/items/:id', requireAuth, async (req, res) => {
    const itemId = req.params.id;

    try {
        const result = await Item.deleteOne({ id: itemId });
        
        if (result.deletedCount === 0) {
            return res.status(404).json({ message: 'Item not found.' });
        }

        res.status(204).send();
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete item.' });
    }
});


// --- START SERVER ---
app.listen(PORT, () => {
    console.log(`[SYS_INIT] Inventory Server operational on http://localhost:${PORT}`);
});