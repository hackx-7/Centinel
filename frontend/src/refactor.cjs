const fs = require('fs');

let content = fs.readFileSync('d:/temp/Centinel/frontend/src/App.jsx', 'utf8');

const headerStart = content.indexOf('{/* ── Header ── */}');
const balanceStart = content.indexOf('{/* ── Balance Card ── */}');
const nlStart = content.indexOf('{/* ── Natural Language Command Bar ── */}');
const aiStart = content.indexOf('{/* ── AI Advisor Card ── */}');
const txStart = content.indexOf('{/* ── Recent Transactions ── */}');
const txEnd = content.indexOf('{/* --- FUND MODAL --- */}');

if (headerStart === -1 || balanceStart === -1 || nlStart === -1 || aiStart === -1 || txStart === -1 || txEnd === -1) {
  console.log('Failed to find sections', {headerStart, balanceStart, nlStart, aiStart, txStart, txEnd});
  process.exit(1);
}

let headerBlock = content.slice(headerStart, balanceStart).trim();
let balanceBlock = content.slice(balanceStart, nlStart).trim();
let nlBlock = content.slice(nlStart, aiStart).trim();
let aiBlock = content.slice(aiStart, txStart).trim();
// For txBlock we need to exclude the closing div tags of the main container which are right before the Fund Modal.
let txBlockRaw = content.slice(txStart, txEnd).trim();
// Remove the last two closing divs: `</div>\n      </div>`
txBlockRaw = txBlockRaw.replace(/<\/div>\s*<\/div>$/, '').trim();
let txBlock = txBlockRaw;

// Apply classes

// Header
headerBlock = headerBlock.replace('bg-white/[0.06]', 'bg-white dark:bg-white/[0.06]');
headerBlock = headerBlock.replace('border-white/10', 'border-slate-200 dark:border-white/10');
headerBlock = headerBlock.replace('shadow-lg', 'shadow-sm dark:shadow-lg');
headerBlock = headerBlock.replace('text-white', 'text-slate-900 dark:text-white');
headerBlock = headerBlock.replace(
  '<div className="relative">',
  `<div className="relative flex items-center gap-3">
            <button
              onClick={() => setIsLightMode(!isLightMode)}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 border border-slate-200 dark:border-white/10 transition-all cursor-pointer text-slate-600 dark:text-slate-300"
            >
              {isLightMode ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <div className="relative">`
);
headerBlock = headerBlock.replace('</div>\n          </div>\n        </div>', '</div>\n          </div>\n          </div>\n        </div>');

// Balance
balanceBlock = balanceBlock.replace('bg-white/[0.06]', 'bg-white dark:bg-white/[0.06]');
balanceBlock = balanceBlock.replace('border-white/10', 'border-slate-200 dark:border-white/10');
balanceBlock = balanceBlock.replace('shadow-xl', 'shadow-sm dark:shadow-xl');
balanceBlock = balanceBlock.replace('text-white tracking-tight', 'text-slate-900 dark:text-white tracking-tight');

// AI
aiBlock = aiBlock.replace('bg-white/[0.06]', 'bg-white dark:bg-white/[0.06]');
aiBlock = aiBlock.replace('border-white/10', 'border-slate-200 dark:border-white/10');
aiBlock = aiBlock.replace('shadow-xl', 'shadow-sm dark:shadow-xl');
aiBlock = aiBlock.replace('text-white', 'text-slate-900 dark:text-white');
aiBlock = aiBlock.replace('text-slate-950', 'text-slate-950 dark:text-slate-950');
aiBlock = aiBlock.replace('bg-white text-slate-950', 'bg-blue-600 dark:bg-white text-white dark:text-slate-950');

// NL
nlBlock = nlBlock.replace('bg-white/[0.06]', 'bg-white dark:bg-white/[0.06]');
nlBlock = nlBlock.replace('border-white/10', 'border-slate-200 dark:border-white/10');
nlBlock = nlBlock.replace('shadow-xl', 'shadow-sm dark:shadow-xl');
nlBlock = nlBlock.replace('text-white', 'text-slate-900 dark:text-white');
nlBlock = nlBlock.replace('bg-black/30', 'bg-slate-100 dark:bg-black/30');
nlBlock = nlBlock.replace('text-white placeholder-slate-600', 'text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500');

// TX
txBlock = txBlock.replace('bg-white/[0.06]', 'bg-white dark:bg-white/[0.06]');
txBlock = txBlock.replace('border-white/10', 'border-slate-200 dark:border-white/10');
txBlock = txBlock.replace('shadow-xl', 'shadow-sm dark:shadow-xl');
txBlock = txBlock.replace('text-white', 'text-slate-900 dark:text-white');
txBlock = txBlock.replace(/hover:bg-white\/\[0\.04\]/g, 'hover:bg-slate-50 dark:hover:bg-white/[0.04]');
txBlock = txBlock.replace(/divide-white\/\[0\.06\]/g, 'divide-slate-100 dark:divide-white/[0.06]');
txBlock = txBlock.replace('text-slate-700', 'text-slate-300 dark:text-slate-700'); 
// Ensure text in transaction items is updated
txBlock = txBlock.replace(/text-white/g, 'text-slate-900 dark:text-white'); // The tx types

const newLayout = `
      <div className="max-w-[1400px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 relative z-10">
        
        {/* Left Column: AI Advisor */}
        <div className="lg:col-span-3 flex flex-col gap-6 order-2 lg:order-1 h-full">
          ${aiBlock}
        </div>

        {/* Center Column: Header, Balance, Transactions */}
        <div className="lg:col-span-6 flex flex-col gap-6 order-1 lg:order-2 h-full">
          ${headerBlock}
          ${balanceBlock}
          ${txBlock}
        </div>

        {/* Right Column: Natural Language */}
        <div className="lg:col-span-3 flex flex-col gap-6 order-3 lg:order-3 h-full">
          ${nlBlock}
        </div>

      </div>
`;

const beforeMainWrapper = content.slice(0, content.indexOf('<div className="max-w-2xl mx-auto space-y-4 relative z-10">'));
const afterTx = content.slice(txEnd);

let updatedContent = beforeMainWrapper + newLayout + '\n\n      ' + afterTx;

const finalContent = updatedContent.replace(
  'className="min-h-screen bg-[#0a1628] p-4 md:p-6 font-sans text-slate-200 relative overflow-hidden"',
  'className="min-h-screen bg-slate-50 dark:bg-[#0a1628] p-4 md:p-6 font-sans text-slate-600 dark:text-slate-200 relative overflow-hidden transition-colors duration-300"'
);

fs.writeFileSync('d:/temp/Centinel/frontend/src/App.jsx', finalContent);
console.log('Successfully re-architected layout.');
