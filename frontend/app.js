import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers';
env.allowLocalModels = false;

// Connect to our new FastAPI Backend
const API_BASE = "http://localhost:8000/api";

const App = {
    aiPipeline: null,
    qrScanner: null,

    init: function() {
        this.setupNav();
        this.switchTab('audit'); // Start on Audit tab by default
    },

    setupNav: function() {
        const navLinks = document.querySelectorAll('nav a');
        navLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const path = link.getAttribute('data-path');
                
                // Update CSS styling for active tab
                navLinks.forEach(l => {
                    l.classList.remove('text-primary');
                    l.classList.add('text-on-surface-variant');
                });
                link.classList.remove('text-on-surface-variant');
                link.classList.add('text-primary');

                this.switchTab(path);
            });
        });
    },

    switchTab: function(tabName) {
        document.getElementById('view-audit').classList.add('hidden');
        document.getElementById('view-history').classList.add('hidden');
        
        if (tabName === 'audit') {
            document.getElementById('view-audit').classList.remove('hidden');
        } else if (tabName === 'history') {
            document.getElementById('view-history').classList.remove('hidden');
            this.loadHistory();
        } else {
            // For Vault and Node, default to showing Audit for now
            document.getElementById('view-audit').classList.remove('hidden'); 
        }
    },

    analyzeRisk: async function() {
        const text = document.getElementById('messageInput').value;
        if (!text) return;

        const resultsDiv = document.getElementById('auditResults');
        resultsDiv.classList.remove('hidden');
        resultsDiv.innerHTML = `<p class="text-on-surface-variant text-center animate-pulse">Sending to Backend...</p>`;

        try {
            // Sends the text to the Python backend to run Regex rules & save to DB
            const response = await fetch(`${API_BASE}/scan`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: text, source: "AUDIT_TAB" })
            });
            const data = await response.json();
            
            let color = 'text-primary';
            if (data.risk_level === 'MEDIUM') color = 'text-tertiary';
            if (data.risk_level === 'HIGH') color = 'text-error';

            let triggersHtml = data.triggers.map(t => `<li class="text-sm mt-2 text-on-surface-variant"><span class="font-bold ${color}">${t.category}</span>: "${t.match}"</li>`).join('');

            resultsDiv.innerHTML = `
                <div class="flex justify-between items-center mb-4 border-b border-outline-variant pb-3">
                    <span class="text-[10px] uppercase font-bold tracking-widest text-on-surface-variant">RISK LEVEL</span>
                    <span class="font-mono font-bold ${color} bg-black/40 px-3 py-1 rounded-md border border-outline-variant shadow-[0_0_10px_currentColor]">${data.risk_level} (${data.score}/100)</span>
                </div>
                <ul class="flex flex-col gap-2">
                    ${triggersHtml || '<li class="text-sm text-primary">No standard threats detected.</li>'}
                </ul>
            `;
        } catch (e) {
            console.error(e);
            resultsDiv.innerHTML = `<p class="text-error text-center font-bold">Failed to connect to backend server. Make sure FastAPI is running on port 8000.</p>`;
        }
    },

    runAIScan: async function() {
        const text = document.getElementById('messageInput').value;
        if (!text) return;

        const resultsDiv = document.getElementById('auditResults');
        resultsDiv.classList.remove('hidden');
        resultsDiv.innerHTML = `<p class="text-tertiary text-center animate-pulse">Loading Deep AI Model on Edge (~20MB)...</p>`;

        try {
            if (!this.aiPipeline) {
                this.aiPipeline = await pipeline('text-classification', 'Xenova/toxic-bert');
            }
            resultsDiv.innerHTML = `<p class="text-tertiary text-center animate-pulse">Analyzing semantics locally...</p>`;
            
            const results = await this.aiPipeline(text);
            const top = results[0];
            const score = (top.score * 100).toFixed(1);
            
            resultsDiv.innerHTML = `
                <div class="p-4 bg-black/40 border border-secondary/30 rounded-xl shadow-[0_0_20px_rgba(255,0,230,0.15)] relative overflow-hidden">
                    <div class="absolute -right-4 -top-4 w-20 h-20 bg-secondary/20 blur-2xl rounded-full"></div>
                    <div class="flex items-center gap-2 mb-3">
                        <span class="material-symbols-outlined text-secondary">neurology</span>
                        <span class="text-[10px] uppercase font-bold tracking-widest text-secondary">DEEP AI SENTIMENT</span>
                    </div>
                    <p class="text-2xl text-on-surface font-mono font-bold capitalize">${top.label} <span class="text-on-surface-variant text-sm font-normal">(${score}% confidence)</span></p>
                    <p class="text-[10px] text-on-surface-variant mt-3 border-t border-secondary/20 pt-2 uppercase tracking-widest">Model ran entirely in browser. Zero data sent to backend.</p>
                </div>
            `;
        } catch(e) {
            console.error(e);
            resultsDiv.innerHTML = `<p class="text-error font-bold text-center">AI Scan Failed. (Check browser console)</p>`;
        }
    },

    scanQR: function() {
        const qrContainer = document.getElementById('qr-reader');
        qrContainer.classList.remove('hidden');

        if (!this.qrScanner) {
            this.qrScanner = new Html5QrcodeScanner("qr-reader", { fps: 10, qrbox: {width: 250, height: 250} }, false);
        }

        this.qrScanner.render((decodedText) => {
            document.getElementById('messageInput').value = decodedText;
            this.qrScanner.clear();
            qrContainer.classList.add('hidden');
            this.analyzeRisk();
        }, (error) => {});
    },

    loadHistory: async function() {
        const container = document.getElementById('historyListContainer');
        container.innerHTML = '<div class="text-center text-on-surface-variant mt-8 animate-pulse">Fetching history from server...</div>';
        
        try {
            const res = await fetch(`${API_BASE}/history`);
            const history = await res.json();
            
            container.innerHTML = '';
            
            if (history.length === 0) {
                container.innerHTML = '<div class="text-center text-on-surface-variant mt-8">No history found in database.</div>';
                return;
            }

            history.forEach(item => {
                let colorClass = 'primary';
                let icon = 'mail';
                if (item.risk_level === 'MEDIUM') {
                    colorClass = 'tertiary';
                    icon = 'link';
                }
                if (item.risk_level === 'HIGH') {
                    colorClass = 'error';
                    icon = 'sms_failed';
                }

                const dateStr = new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});

                const card = `
                    <div class="block glass-panel rounded-xl p-4 relative group overflow-hidden border border-${colorClass}/30 transition-all hover:border-${colorClass}/60 hover:shadow-[0_0_20px_rgba(var(--${colorClass}),0.2)]">
                        <div class="absolute left-0 top-0 bottom-0 w-[3px] bg-${colorClass} shadow-[0_0_10px_currentColor]"></div>
                        <div class="flex items-start gap-4">
                            <div class="w-12 h-12 rounded-lg bg-black/50 border border-outline-variant flex items-center justify-center flex-shrink-0 shadow-inner">
                                <span class="material-symbols-outlined text-${colorClass} text-[24px] drop-shadow-[0_0_8px_currentColor]">${icon}</span>
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex items-center justify-between gap-2 mb-1">
                                    <span class="font-mono text-on-surface truncate text-sm font-bold">Scan #${item.id}</span>
                                    <span class="text-[9px] uppercase font-bold tracking-widest text-${colorClass} bg-${colorClass}/10 px-2 py-1 rounded-md border border-${colorClass}/20">RISK: ${item.score}</span>
                                </div>
                                <p class="text-sm font-light text-on-surface-variant line-clamp-2 mt-1">${item.text}</p>
                                <div class="flex items-center justify-between mt-3 pt-3 border-t border-outline-variant/30">
                                    <div class="flex items-center gap-2">
                                        <span class="w-2 h-2 rounded-full bg-${colorClass} shadow-[0_0_8px_currentColor]"></span>
                                        <span class="font-mono text-${colorClass}/90 text-[10px] font-bold">${item.risk_level}_THREAT</span>
                                    </div>
                                    <span class="font-mono text-on-surface-variant/60 text-[10px]">${dateStr}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
                container.innerHTML += card;
            });

        } catch (e) {
            console.error(e);
            container.innerHTML = '<div class="text-center text-error mt-8">Failed to connect to backend history database.</div>';
        }
    }
};

window.App = App;
document.addEventListener('DOMContentLoaded', () => App.init());
