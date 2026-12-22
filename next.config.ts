import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // No dev request URL logging: share capabilities are embedded in the path.
  logging: {incomingRequests:false},
  async headers(){
    const headers=[{key:"Cache-Control",value:"no-store"},{key:"X-Robots-Tag",value:"noindex, nofollow"},{key:"Referrer-Policy",value:"no-referrer"}];
    return [{source:"/share/:path*",headers},{source:"/api/v1/shares/:path*",headers},{source:"/api/v1/trips/:tripId/shares/:path*",headers},
      {source:"/sw.js",headers:[{key:"Cache-Control",value:"no-store"},{key:"Service-Worker-Allowed",value:"/"},{key:"X-Content-Type-Options",value:"nosniff"}]},
      {source:"/pwa/offline-v1.html",headers:[{key:"Cache-Control",value:"no-store"},{key:"Referrer-Policy",value:"no-referrer"},{key:"X-Robots-Tag",value:"noindex, nofollow"},{key:"Content-Security-Policy",value:"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}]},
      {source:"/trips/:path*",headers:[{key:"Cache-Control",value:"no-store"}]},{source:"/account/:path*",headers:[{key:"Cache-Control",value:"no-store"}]},{source:"/auth/:path*",headers:[{key:"Cache-Control",value:"no-store"}]}];
  },
};

export default nextConfig;
