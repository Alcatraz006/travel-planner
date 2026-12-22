import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // No dev request URL logging: share capabilities are embedded in the path.
  logging: {incomingRequests:false},
  async headers(){
    const headers=[{key:"Cache-Control",value:"no-store"},{key:"X-Robots-Tag",value:"noindex, nofollow"},{key:"Referrer-Policy",value:"no-referrer"}];
    return [{source:"/share/:path*",headers},{source:"/api/v1/shares/:path*",headers},{source:"/api/v1/trips/:tripId/shares/:path*",headers}];
  },
};

export default nextConfig;
