const fs = require('fs');
const path = 'C:/WebViewApps/DotCircles/web/forum/circles.html';
let content = fs.readFileSync(path, 'utf8');

// Remove debug logging lines we added
content = content.replace('console.log("DEBUG renderRichText called, input length:", html.length);', '');
content = content.replace('console.log("DEBUG store:", match, "offset:", offset); return storeUrl(match);', 'return storeUrl(match);');
content = content.replace('console.log("DEBUG skip:", match, "offset:", offset); return match; // don\'t tokenize — already inside an attribute', 'return match; // don\'t tokenize — already inside an attribute');

// Replace the entire renderRichText function
const oldFnStart = content.indexOf('function renderRichText(html) {');
const oldFnEnd = content.indexOf('\n    }', oldFnStart) + '\n    }'.length;
const before = content.slice(0, oldFnStart);
const after = content.slice(oldFnEnd);

const newFn = `    // Convert markdown links [text](url), bare URLs, and media embeds (YouTube/Vimeo) into HTML.
    function renderRichText(html) {
      // Protect URLs already inside HTML attributes (src="...", href="...")
      const attrStore = [];
      let attrIndex = 0;
      html = html.replace(/(src|href)="(https?:\/\/[^"]+)"/g, function(_, attr, url) {
        const token = '__ATTR' + attrIndex + '__';
        attrStore[attrIndex] = url;
        attrIndex++;
        return attr + '="' + token + '"';
      });

      const urlStore = [];
      let urlIndex = 0;

      function storeUrl(url) {
        const token = '__URL' + urlIndex + '__';
        urlStore[urlIndex] = url;
        urlIndex++;
        return token;
      }

      // Step 1: Store bare URLs as tokens (skip URLs already inside attributes)
      html = html.replace(/(https?:\/\/[^\\s<>"'\\(\\)]+)/g, function(match) {
        return storeUrl(match);
      });

      // Step 2: Convert [text](__URL_n__) markdown links to <a> tags
      html = html.replace(/\\[([^\\]]+)\\]\\((__URL\\d+__)\\)/g, function(_, text, token) {
        const m = token.match(/__URL(\\d+)__/);
        const url = urlStore[parseInt(m[1])];
        return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + text + '</a>';
      });

      // Step 3: Convert remaining tokens — YouTube/Vimeo embeds or plain <a> links
      html = html.replace(/__URL(\\d+)__/g, function(_, idx) {
        const url = urlStore[parseInt(idx)];
        const yt = url.match(/(?:youtube\\.com\\/watch\\?v=|youtu\\.be\\/)([a-zA-Z0-9_-]{11})/);
        if (yt) {
          return '<div class="embed-container"><iframe src="https://www.youtube.com/embed/' + yt[1] + '" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="width:100%;height:200px;border-radius:8px;margin:6px 0;"></iframe></div>';
        }
        const vi = url.match(/vimeo\\.com\\/(\\d+)/);
        if (vi) {
          return '<div class="embed-container"><iframe src="https://player.vimeo.com/video/' + vi[1] + '" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen style="width:100%;height:200px;border-radius:8px;margin:6px 0;"></iframe></div>';
        }
        return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
      });

      // Step 4: Restore protected attribute URLs
      html = html.replace(/__ATTR(\\d+)__/g, function(_, idx) {
        const url = attrStore[parseInt(idx)];
        return '="' + url + '"';
      });

      return html;
    }`;

content = before + newFn + after;

fs.writeFileSync(path, content);
console.log('Done');
