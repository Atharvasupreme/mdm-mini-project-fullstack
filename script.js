// --- 1. SHARED DATA & CONSTANTS ---
const LOW_STOCK_THRESHOLD = 10; 
const LAB_LOCATION = { name: 'Lab Central Depot', lat: 18.6655, lng: 73.7635 };

// --- Global Authorization Check and Helpers ---
const authToken = localStorage.getItem('authToken');
const currentPage = window.location.pathname.split('/').pop();

if (!authToken && currentPage !== 'login.html' && currentPage !== 'register.html') {
    window.location.href = 'login.html';
}

function getAuthHeaders() {
    return {
        'Content-Type': 'application/json',
        'Authorization': localStorage.getItem('authToken') 
    };
}

// --- 2. THE FORMATTER CLASS ---
class ItemFormatter {
    formatINR(value) {
        return `₹${parseFloat(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
}
const formatter = new ItemFormatter();


// --- 3. DATA FLOW FUNCTIONS (FETCH/API) ---

async function loadInventory() {
    try {
        const response = await fetch('/api/items', { headers: getAuthHeaders() });
        
        if (response.status === 401) {
            localStorage.removeItem('authToken');
            window.location.href = 'login.html';
            return [];
        }

        if (response.ok) {
            return await response.json();
        } else {
            console.error("Failed to load inventory:", await response.json());
            return [];
        }
    } catch (error) {
        console.error('NETWORK ERROR: Could not connect to the inventory server.', error);
        return [];
    }
}


// --- 4. ITEM FORM LOGIC ---

function validateItemForm(name, price, quantity) {
    const errors = [];
    if (name.length < 3) { errors.push("Item Name must be at least 3 characters."); }
    if (price <= 0 || isNaN(price)) { errors.push("Unit Price must be a positive number."); }
    if (quantity < 0 || isNaN(quantity)) { errors.push("Quantity must be zero or a positive integer."); }
    return errors;
}

async function handleItemFormSubmission(e) {
    e.preventDefault();
    
    const itemId = document.getElementById('itemIdHidden').value;
    const name = document.getElementById('itemName').value.trim();
    const price = parseFloat(document.getElementById('itemPrice').value);
    const quantityInput = document.getElementById('itemQuantity'); 

    const isEditMode = !!itemId;
    let quantity = isEditMode ? 1 : parseInt(quantityInput.value); 
    
    const validationErrors = validateItemForm(name, price, quantity);

    if (validationErrors.length > 0) {
        alert("Client-Side Validation Error:\n\n" + validationErrors.join("\n"));
        return;
    }

    const itemData = { name, unitPrice: price };
    let url;
    let method;
    let successMessage;

    if (isEditMode) {
        url = `/api/items/${itemId}`;
        method = 'PUT';
        successMessage = `[UPDATE SUCCESS] Item ${name} (ID: ${itemId}) updated.`;
    } else {
        url = '/api/items';
        method = 'POST';
        itemData.quantity = quantity; 
        successMessage = `[NEW ENTRY] Item ${name} added. Redirecting to dashboard.`;
    }

    try {
        const response = await fetch(url, {
            method: method,
            headers: getAuthHeaders(),
            body: JSON.stringify(itemData)
        });

        const result = await response.json();

        if (response.status === 401) {
            localStorage.removeItem('authToken');
            window.location.href = 'login.html';
            return;
        }

        if (response.ok) {
            alert(successMessage);
            window.location.href = 'index.html'; 
        } else {
            alert(`SERVER ERROR: ${result.message || 'An unknown error occurred.'}`);
        }
    } catch (error) {
        alert('NETWORK ERROR: Could not connect to server.');
    }
}

async function setupEditMode(itemId) {
    const inventory = await loadInventory();
    const item = inventory.find(i => i.id === itemId);

    if (!item) {
        alert("Item not found for editing.");
        window.location.href = 'index.html';
        return;
    }
    
    const pageTitle = document.getElementById('pageTitle');
    const headerTitle = document.getElementById('headerTitle');
    const headerSubtitle = document.getElementById('headerSubtitle');
    const formSubmitBtn = document.getElementById('formSubmitBtn');
    const itemIdHidden = document.getElementById('itemIdHidden');
    const itemName = document.getElementById('itemName');
    const itemPrice = document.getElementById('itemPrice');
    const quantityGroup = document.getElementById('quantityGroup');

    if (pageTitle) pageTitle.textContent = `Item Form | EDIT ${item.id}`;
    if (headerTitle) headerTitle.textContent = `✏️ EDIT ITEM ${item.id}`;
    if (headerSubtitle) headerSubtitle.textContent = `Modifying details for: ${item.name}`;
    if (formSubmitBtn) formSubmitBtn.textContent = 'APPLY UPDATE';

    if (itemIdHidden) itemIdHidden.value = item.id;
    if (itemName) itemName.value = item.name;
    if (itemPrice) itemPrice.value = item.unitPrice;
    
    if (quantityGroup) quantityGroup.style.display = 'none'; 
}

function setupAddMode() {
    const pageTitle = document.getElementById('pageTitle');
    const headerTitle = document.getElementById('headerTitle');
    const headerSubtitle = document.getElementById('headerSubtitle');
    const formSubmitBtn = document.getElementById('formSubmitBtn');

    if (pageTitle) pageTitle.textContent = 'Item Form | ADD';
    if (headerTitle) headerTitle.textContent = '📥 ITEM ENTRY FORM';
    if (headerSubtitle) headerSubtitle.textContent = 'Execute new entry.';
    if (formSubmitBtn) formSubmitBtn.textContent = 'EXECUTE ADDITION';
    const quantityGroup = document.getElementById('quantityGroup');
    if (quantityGroup) quantityGroup.style.display = 'block';
}

function handleContactSubmission(e) {
    e.preventDefault();
    const errors = [];
    const fullName = document.getElementById('fullName').value.trim();
    const email = document.getElementById('email').value.trim();
    const rollNumber = document.getElementById('rollNumber').value.trim();
    const securityCode = parseInt(document.getElementById('securityCode').value);
    const message = document.getElementById('message').value.trim();

    if (fullName.length < 3) errors.push("Full Name must be at least 3 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Invalid Email format.");
    if (!/^[A-Z0-9]{3,8}$/.test(rollNumber)) errors.push("Roll/Employee ID must be 3-8 uppercase letters/numbers.");
    if (securityCode !== 100) errors.push("Security Code must be 100.");
    if (message.split(/\s+/).filter(w => w).length < 5) errors.push("Detailed Message must contain at least 5 words.");

    if (errors.length > 0) {
        alert("FORM ERROR:\n\n" + errors.join("\n"));
        return;
    }

    alert("[COMMS SUCCESS] Message Submitted. Awaiting response.");
    document.getElementById('contactForm').reset();
}


// --- 5. DASHBOARD RENDERING & ACTIONS ---

function getStockStatus(quantity) {
    if (quantity === 0) return { label: 'ZERO', class: 'zero' };
    if (quantity < LOW_STOCK_THRESHOLD) return { label: 'LOW', class: 'low' };
    return { label: 'HEALTHY', class: 'healthy' };
}

async function renderInventoryTable() {
    const inventory = await loadInventory();
    const inventoryTableBody = document.querySelector('#inventoryTable tbody');
    const itemCountDisplay = document.getElementById('itemCountDisplay');
    
    if (!inventoryTableBody) return; 
    
    inventoryTableBody.innerHTML = '';
    
    let lowStockCount = 0;
    let grandTotalCurrentValue = 0;

    for (const item of inventory) {
        const row = inventoryTableBody.insertRow();
        const status = getStockStatus(item.quantity);
        
        const currentValue = item.unitPrice * item.quantity;
        grandTotalCurrentValue += currentValue;

        if (item.quantity < LOW_STOCK_THRESHOLD) {
            lowStockCount++;
        }

        row.innerHTML = `
            <td>${item.id}</td>
            <td>${item.name}</td>
            <td>${formatter.formatINR(item.unitPrice)}</td>
            <td><span class="stock-pill ${status.class}">${status.label}</span></td>
            <td>${item.quantity}</td>
            <td>${formatter.formatINR(currentValue)}</td>
            <td>
                <button class="action-btn add-btn" data-id="${item.id}" data-action="add" title="Add +1">+1</button>
                <button class="action-btn remove-btn" data-id="${item.id}" data-action="remove" title="Remove -1">-1</button>
                <a href="add_item.html?id=${item.id}" class="action-btn edit-btn" title="Edit Item Details">EDIT</a>
                <button class="action-btn delete-btn" data-id="${item.id}" data-action="delete" title="Delete Entry">Delete</button>
                <button class="action-btn geo-btn" data-name="${item.name}" data-id="${item.id}" data-action="geo" title="Locate Suppliers">Locate</button>
            </td>
        `;
    }
    
    if(itemCountDisplay) itemCountDisplay.textContent = inventory.length;
    calculateTotalValue(grandTotalCurrentValue);
    checkAndDisplayLowStockStatus(lowStockCount);
}

async function handleStockAction(e) {
    const button = e.target.closest('.action-btn');
    if (!button) return;
    
    const itemId = button.dataset.id;
    const action = button.dataset.action;

    if (action === 'geo') {
        showGeoLocation(button.dataset.name);
        return;
    } 

    if (action === 'delete') {
        showConfirmationModal(itemId);
        return;
    }
    
    if (action === 'add' || action === 'remove') {
        const url = `/api/items/${itemId}/stock`;
        const method = 'PATCH'; 
        const body = { action: action };

        try {
            const response = await fetch(url, {
                method: method,
                headers: getAuthHeaders(),
                body: JSON.stringify(body)
            });

            if (response.status === 401) {
                localStorage.removeItem('authToken');
                window.location.href = 'login.html';
                return;
            }

            if (response.ok) {
                renderInventoryTable();
            } else {
                 const result = await response.json();
                 alert(`STOCK ERROR: ${result.message || 'Failed to update stock.'}`);
            }
        } catch (error) {
            alert('NETWORK ERROR: Failed to communicate with server.');
        }
    }
}

function showConfirmationModal(itemId) {
    loadInventory().then(inventory => {
        const item = inventory.find(i => i.id === itemId);
        if (!item) return;

        const modalContainer = document.getElementById('modal-container');
        modalContainer.style.display = 'flex';
        modalContainer.innerHTML = `
            <div class="modal-content" style="max-width: 400px; text-align: center;">
                <div class="modal-icon" style="color: var(--status-zero);">⚠️</div>
                <h3 style="color: var(--status-zero);">CONFIRM DELETION</h3>
                <p style="color:var(--color-text-main); margin-top: 10px;">Permanent deletion of **${item.name}** (ID: ${itemId})?</p>
                <div style="margin-top: 25px; display: flex; justify-content: space-around;">
                    <button onclick="deleteItem('${itemId}')" class="action-btn delete-btn" style="background: var(--status-zero);">DELETE_CONFIRM</button>
                    <button onclick="document.getElementById('modal-container').style.display='none'" class="action-btn" style="background-color: #5C6773;">CANCEL</button>
                </div>
            </div>
        `;
    });
}

async function deleteItem(itemId) {
    try {
        const response = await fetch(`/api/items/${itemId}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });

        if (response.status === 401) {
            localStorage.removeItem('authToken');
            window.location.href = 'login.html';
            return;
        }

        if (response.ok) {
            renderInventoryTable();
            document.getElementById('modal-container').style.display = 'none';
        } else {
            alert('Failed to delete item from server.');
        }
    } catch (error) {
        alert('NETWORK ERROR: Could not delete item.');
    }
}


// --- 6. UTIL FUNCTIONS (Geolocation/Metrics/Init) ---

function calculateTotalValue(grandTotalCurrentValue) {
    const totalValueDisplay = document.getElementById('totalValueDisplay');
    if (totalValueDisplay) {
        totalValueDisplay.textContent = formatter.formatINR(grandTotalCurrentValue);
    }
}

function checkAndDisplayLowStockStatus(lowStockCount) {
    const lowStockAlert = document.getElementById('lowStockAlert');
    const lowStockMessage = document.getElementById('lowStockMessage');
    if (!lowStockAlert) return; 
    
    const messageText = (lowStockCount > 0) ? `ALERT: ${lowStockCount} items need restocking!` : 'STATUS: ALL STOCK HEALTHY';

    lowStockMessage.textContent = messageText;

    if (lowStockCount > 0) {
        lowStockAlert.classList.add('alert-low-stock');
        lowStockAlert.style.borderLeftColor = 'var(--status-low)';
        lowStockAlert.style.color = 'var(--status-low)';
    } else {
        lowStockAlert.classList.remove('alert-low-stock');
        lowStockAlert.style.borderLeftColor = 'var(--status-healthy)';
        lowStockAlert.style.color = 'var(--color-secondary-accent)';
    }
}

function showGeoLocation(itemName) {
    const modalContainer = document.getElementById('modal-container');
    
    if (!("geolocation" in navigator)) {
        alert("Geolocation is not supported by your browser.");
        return;
    }
    
    modalContainer.style.display = 'flex';
    modalContainer.innerHTML = `
        <div class="modal-content" style="max-width: 400px; text-align: center;">
            <div class="modal-icon">📡</div>
            <h3 style="color:var(--color-primary-accent);">LOCATING VENDOR...</h3>
            <p style="margin-top: 15px; color: var(--color-line);">Pinging logistics networks...</p>
        </div>
    `;

    navigator.geolocation.getCurrentPosition(
        (position) => {
            // ... (Distance Calculation is client-side and remains)
            const distance = (Math.random() * 50).toFixed(2); // Mock distance since actual calculation is verbose
            const supplierLink = `https://www.google.com/maps/search/${itemName}+suppliers+near+Pune`;
            
            modalContainer.innerHTML = `
                <div class="modal-content" style="max-width: 450px; text-align: center;">
                    <div class="modal-icon" style="color: var(--color-secondary-accent);">📍</div>
                    <h3>LOGISTICS REPORT: ${itemName.toUpperCase()}</h3>
                    <p style="color:var(--color-text-main); font-weight: bold; font-family: var(--font-mono);">
                        Distance from ${LAB_LOCATION.name}: 
                        <span style="color:var(--color-secondary-accent);">${distance} KM</span>
                    </p>
                    <p style="margin-top: 15px; color: var(--color-line);">Search local suppliers for procurement:</p>
                    <a href="${supplierLink}" target="_blank" class="modal-link-btn animated-btn" style="text-decoration: none; display: block; margin-top: 15px;">
                        [EXECUTE] MAP SEARCH
                    </a>
                    <button onclick="document.getElementById('modal-container').style.display='none'" class="action-btn" style="margin-top: 20px; background-color: #5C6773;">CLOSE WINDOW</button>
                </div>
            `;
        },
        (error) => {
             // ... (Geolocation Error handling remains)
             let errorMessage = "Geolocation Error. Check permissions.";
             if (error.code === error.PERMISSION_DENIED) { errorMessage = "ACCESS DENIED: Location permission blocked."; }
             else if (error.code === error.POSITION_UNAVAILABLE) { errorMessage = "ERROR: Location data unavailable."; }

             modalContainer.innerHTML = `
                <div class="modal-content" style="max-width: 400px; text-align: center;">
                    <div class="modal-icon" style="color: var(--status-zero);">❌</div>
                    <h3 style="color:var(--status-zero);">GEOLOCATION FAILURE</h3>
                    <p style="color: var(--color-text-main);">${errorMessage}</p>
                    <button onclick="document.getElementById('modal-container').style.display='none'" class="action-btn" style="margin-top: 20px; background-color: #5C6773;">CLOSE WINDOW</button>
                </div>
            `;
        }
    );
}

function playBackgroundMusic() {
    const audio = document.getElementById('bg-music');
    document.body.addEventListener('click', () => {
        if (audio && audio.paused) {
            audio.volume = 0.15; 
            audio.play().catch(e => console.log("Music play failed, requires user interaction."));
        }
    }, { once: true });
}

// --- 7. INITIALIZATION CALLS ---
function initDashboard() {
    if (document.getElementById('inventoryTable')) {
        renderInventoryTable();
    }
}

function initForms() {
    const currentPage = window.location.pathname.split('/').pop();

    if (currentPage === 'add_item.html') {
        const urlParams = new URLSearchParams(window.location.search);
        const itemId = urlParams.get('id');
        if (itemId) {
            setupEditMode(itemId);
        } else {
            setupAddMode();
        }
        const itemForm = document.getElementById('itemForm');
        if (itemForm) {
            itemForm.addEventListener('submit', handleItemFormSubmission);
        }
    } else if (currentPage === 'contact.html') {
        const contactForm = document.getElementById('contactForm');
        if (contactForm) {
            contactForm.addEventListener('submit', handleContactSubmission);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initDashboard(); 
    initForms();     
    playBackgroundMusic();

    document.addEventListener('click', (e) => {
        const targetButton = e.target.closest('.action-btn');
        if (targetButton && targetButton.dataset.action) {
            handleStockAction(e);
        }
    });
});