#!/usr/bin/env node

/**
 * CLI test runner.
 * Usage: node cli.js https://example.com
 */

const { checkPage } = require('./checkLinks');

const url = process.argv[2];

if (!url) {
  console.error('Usage: node cli.js <url>');
  process.exit(1);
}

(async () => {
         console.log(`Checking ${url} ...\n`);

         try {
           const report = await checkPage(url);

           console.log(`Domain checked:      ${report.baseDomain}`);
           console.log(`Total links found:   ${report.totalLinks}`);
           console.log(`Unique links:        ${report.uniqueLinks}`);
           console.log(`Broken links:        ${report.brokenCount}`);
           console.log(`Links to other domains: ${report.externalCount}\n`);

           if (report.brokenCount === 0) {
             console.log('No broken links found. ✅');
           } else {
             console.log('--- BROKEN LINKS ---');
             report.broken.forEach((b, i) => {
                                                  console.log(`${i + 1}. ${b.absoluteUrl}`);
                                                  console.log(`   Status: ${b.status ?? 'no response'} ${b.error ? '(' + b.error + ')' : ''}`);
                                                  console.log(`   Link text: "${b.linkText}"`);
                                                  console.log(`   Location:  ${b.location.section ? 'section #' + b.location.section : 'unknown section'}${b.location.nearestHeading ? ', near heading "' + b.location.nearestHeading + '"' : ''}`);
                                                  console.log('');
                                                });
           }

           if (report.externalCount > 0) {
             console.log('--- LINKS TO OTHER DOMAINS (double-check these) ---');
             report.external.forEach((b, i) => {
                                                    console.log(`${i + 1}. ${b.absoluteUrl}  (domain: ${b.domain})`);
                                                    console.log(`   Link text: "${b.linkText}"`);
                                                    console.log(`   Location:  ${b.location.section ? 'section #' + b.location.section : 'unknown section'}${b.location.nearestHeading ? ', near heading "' + b.location.nearestHeading + '"' : ''}`);
                                                    console.log('');
                                                  });
           }
         } catch (err) {
           console.error('Failed to check page:', err.message);
           process.exit(1);
         }
       })();
