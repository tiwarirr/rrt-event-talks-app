import os
import re
import time
import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION = 900  # 15 minutes cache
cache = {
    "data": None,
    "last_fetched": 0
}

def parse_entry_content(content_html):
    # Find all h3 tags and the content between them
    parts = re.split(r'<h3>(.*?)</h3>', content_html)
    updates = []
    if len(parts) > 1:
        for i in range(1, len(parts), 2):
            tag = parts[i].strip()
            body = parts[i+1].strip() if i+1 < len(parts) else ""
            updates.append({
                "type": tag,
                "content_html": body
            })
    else:
        updates.append({
            "type": "General",
            "content_html": content_html.strip()
        })
    return updates

def fetch_and_parse_feed():
    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        feed_title = root.find('atom:title', ns).text if root.find('atom:title', ns) is not None else "BigQuery Release Notes"
        feed_updated = root.find('atom:updated', ns).text if root.find('atom:updated', ns) is not None else ""
        
        releases = []
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else ""
            updated = entry.find('atom:updated', ns).text if entry.find('atom:updated', ns) is not None else ""
            entry_id = entry.find('atom:id', ns).text if entry.find('atom:id', ns) is not None else ""
            
            # Find alternate link
            link_elem = entry.find("atom:link[@rel='alternate']", ns)
            link = ""
            if link_elem is not None:
                link = link_elem.attrib.get('href', '')
            else:
                # Fallback to any link
                link_elem = entry.find("atom:link", ns)
                if link_elem is not None:
                    link = link_elem.attrib.get('href', '')
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ""
            
            updates = parse_entry_content(content_html)
            
            releases.append({
                "title": title,
                "updated": updated,
                "id": entry_id,
                "link": link,
                "updates": updates
            })
            
        return {
            "title": feed_title,
            "updated": feed_updated,
            "releases": releases,
            "success": True
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "releases": []
        }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    if force_refresh or not cache["data"] or (now - cache["last_fetched"] > CACHE_DURATION):
        data = fetch_and_parse_feed()
        if data.get("success"):
            cache["data"] = data
            cache["last_fetched"] = now
        else:
            # If fetch failed but we have cached data, return cached data with warning
            if cache["data"]:
                cached_data = cache["data"].copy()
                cached_data["warning"] = f"Failed to refresh. Showing cached data from {time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache['last_fetched']))}."
                return jsonify(cached_data)
            return jsonify(data), 500
            
    return jsonify(cache["data"])

if __name__ == '__main__':
    # Use environment port or default to 5001 to avoid AirPlay conflict on macOS
    port = int(os.environ.get("PORT", 5001))
    app.run(host='0.0.0.0', port=port, debug=True)
