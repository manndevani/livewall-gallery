// Veil: a faceless figure wrapped in cloth, in the dark, with coloured light flowing over it.
#ifdef GL_ES
#define SKIP
#else
#define SKIP [branch]
#endif
float hash(float2 p){ float3 q = frac(float3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return frac((q.x + q.y) * q.z); }
float noise(float2 p){ // smooth random hills; the four corners are worked out together
    float2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
    float4 x = frac(float4(i.x, i.x + 1.0, i.x, i.x + 1.0) * 0.1031), y = frac(float4(i.y, i.y, i.y + 1.0, i.y + 1.0) * 0.1031);
    float4 k = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33); // dot(q, q.yzx + 33.33) for q = x y x
    float4 h = frac((x + y + 2.0 * k) * (x + k));
    return lerp(lerp(h.x, h.y, f.x), lerp(h.z, h.w, f.x), f.y); }
float soft(float2 p){ return 0.64 * noise(p) + 0.36 * noise(p * 2.03 + 17.3); }
// The body: rounded shapes that melt into each other. It stands still and is seen straight from the front, so
// for each shape two numbers are enough: x = how far this place is outside its outline (< 0: inside), and
// y = how far its front stands out towards us. No stepping into the picture is needed.
float join(float a, float b, float k){ float h = saturate(0.5 + 0.5 * (b - a) / k); return lerp(b, a, h) - k * h * (1.0 - h); }
// how far a round shape stands out, from 0 at its rim to 1 in its middle, without a crease where it begins
float swell(float q){ float h = saturate(1.0 - q); return h * h * (3.0 - 2.0 * h); }
float2 melt(float2 a, float2 b, float k){ return float2(join(a.x, b.x, k), -join(-a.y, -b.y, k * 1.3)); }
float2 egg(float2 p, float2 c, float z, float3 r){ p -= c; float2 u = p / r.xy; float q = dot(u, u), k = sqrt(q);
    return float2(k * (k - 1.0) / max(length(u / r.xy), 0.001), z + r.z * (1.5 * swell(q * 0.55) - 0.5)); }
float2 limb(float2 p, float3 a, float3 b, float ra, float rb){ float2 e = b.xy - a.xy, w = p - a.xy; float h = saturate(dot(w, e) / dot(e, e)), r = lerp(ra, rb, h), d = length(w - e * h);
    return float2(d - r, lerp(a.z, b.z, h) + r * (1.9 * swell(d * d / (r * r) * 0.45) - 0.9)); }
float headShape(float2 p){
    p -= float2(-0.004, 0.300); p.x -= 0.10 * p.y;
    return join(egg(p, float2(0.0, 0.022), 0.0, float3(0.061, 0.070, 0.074)).x, egg(p, float2(-0.006, -0.030), 0.0, float3(0.042, 0.056, 0.048)).x, 0.040); }
float2 bodyShape(float2 p){
    float2 d = limb(p, float3(0.004, 0.270, -0.014), float3(0.0, 0.120, -0.020), 0.033, 0.040);
    d = melt(d, limb(p, float3(0.020, 0.150, -0.024), float3(0.128, 0.086, -0.016), 0.020, 0.030), 0.045);
    d = melt(d, limb(p, float3(-0.020, 0.150, -0.024), float3(-0.128, 0.078, -0.016), 0.020, 0.030), 0.045);
    float2 t = egg(p, float2(0.0, -0.010), 0.0, float3(0.128, 0.150, 0.078));
    t = melt(t, egg(p, float2(0.0, -0.200), 0.004, float3(0.106, 0.170, 0.070)), 0.080);
    t = melt(t, egg(p, float2(0.004, -0.470), 0.0, float3(0.150, 0.230, 0.090)), 0.100);
    d = melt(d, t, 0.050);
    // the arms, under wide sleeves that hang down into the robe
    float2 r = melt(limb(p, float3(0.140, 0.062, -0.010), float3(0.172, -0.130, -0.016), 0.043, 0.046), limb(p, float3(0.172, -0.130, -0.016), float3(0.150, -0.400, -0.030), 0.046, 0.060), 0.050);
    float2 l = melt(limb(p, float3(-0.140, 0.054, -0.010), float3(-0.178, -0.140, -0.010), 0.043, 0.048), limb(p, float3(-0.178, -0.140, -0.010), float3(-0.060, -0.235, 0.012), 0.048, 0.044), 0.045);
    l = melt(l, limb(p, float3(-0.150, -0.180, 0.0), float3(-0.165, -0.480, 0.0), 0.040, 0.085), 0.090); // the sleeve's cloth, falling
    return melt(d, melt(r, l, 0.030), 0.060); }
float cloth(float2 p){ // how far the folds stand out: long ones falling from the shoulders, slanting ones across the front
    float hang = p.x * (1.0 + 1.6 * (p.y + 0.10) * (p.y + 0.10)) + 0.030 * noise(p * 7.0);
    float a = noise(float2(hang * 26.0 + 1.5 * p.y, p.y * 3.2 + 7.0));
    float b = noise(float2((p.y + 0.55 * p.x) * 24.0, (p.x - 0.5 * p.y) * 5.0 + 31.0));
    float low = smoothstep(0.080, -0.10, p.y);
    return ((a - 0.5) * 0.026 + (b - 0.5) * 0.016 * smoothstep(0.02, -0.16, p.y)) * low
         + 0.0045 * smoothstep(0.006, -0.004, p.y - 0.078 - 1.1 * p.x * p.x); } // the robe's collar
float3 robe(float u){ // from the collar down: amber, grey-teal, amber, red, violet, dark
    float3 c = lerp(float3(0.78,0.43,0.17), float3(0.62,0.47,0.36), smoothstep(0.06, 0.24, u));
    c = lerp(c, float3(0.43,0.54,0.56), smoothstep(0.20, 0.36, u));
    c = lerp(c, float3(0.24,0.43,0.47), smoothstep(0.34, 0.50, u));
    c = lerp(c, float3(0.56,0.62,0.63), smoothstep(0.48, 0.66, u));
    c = lerp(c, float3(0.66,0.43,0.26), smoothstep(0.64, 0.78, u));
    c = lerp(c, float3(0.88,0.46,0.19), smoothstep(0.74, 0.88, u));
    c = lerp(c, float3(0.68,0.17,0.30), smoothstep(0.86, 1.00, u));
    c = lerp(c, float3(0.22,0.10,0.38), smoothstep(0.98, 1.12, u));
    return lerp(c, float3(0.010,0.010,0.030), smoothstep(1.08, 1.28, u)); }
float3 shade(float3 c, float h){ // into a broad shadow: amber, magenta, violet, black
    c = lerp(c, float3(0.78,0.38,0.22), 0.65 * smoothstep(0.04, 0.28, h));
    c = lerp(c, float3(0.66,0.16,0.34), smoothstep(0.22, 0.48, h));
    c = lerp(c, float3(0.20,0.12,0.44), smoothstep(0.44, 0.68, h));
    return lerp(c, float3(0.007,0.007,0.018), smoothstep(0.60, 0.95, h)); }
void mainImage(out float4 o, in float2 fc)
{
    float2 R = iResolution.xy, uv = (fc - 0.5 * R) / R.y;
    float t = iTime * 6.2831853 / 120.0;           // every speed below is a whole number of turns in 120 seconds
    float2 p = uv - float2(0.24, 0.02);
    float3 col = float3(0.004,0.005,0.008) + float3(0.012,0.010,0.018) * exp(-dot(p, p) * 5.0);
    SKIP if (abs(p.x) < 0.36) {
        float fold = cloth(p);
        float2 b = p + float2(0.014 * sin(p.y * 7.0 + 0.6), 0.0); // the weight on one leg
        float2 body = bodyShape(b);
        float near = max(body.x - fold, 0.0), deep = max(fold - body.x, 0.0), hn = max(headShape(p), 0.0);
        SKIP if (min(near, hn) < 0.14) { // further out there is no light to work out
        // the light's own movement
        float2 r1 = float2(cos(14.0 * t), sin(14.0 * t)), r2 = float2(sin(10.0 * t + 1.0), cos(10.0 * t + 1.0));
        float2 w = float2(soft(p * 4.2 + 0.75 * r1 + 20.0), soft(p * 4.2 + 0.75 * r2 + 51.0)) - 0.5;
        float big = soft(p * float2(4.4, 3.2) + 1.3 * w + 0.9 * r2 + 80.0) - 0.5;
        float warm = saturate(0.70 + 1.9 * big + 0.9 * w.x);
        float3 rim = lerp(float3(0.66,0.18,0.42), float3(1.00,0.55,0.23), warm);
        float cover = smoothstep(0.0062, 0.0004, near), head = smoothstep(0.0040, 0.0002, hn);
        SKIP if (cover > 0.0) {
            // which way the surface faces, from how it rises a little to the right and a little up
            float e = 0.004;
            float2 rise = float2(bodyShape(b + float2(e, 0.0)).y + cloth(p + float2(e, 0.0)), bodyShape(b + float2(0.0, e)).y + cloth(p + float2(0.0, e))) - body.y - fold;
            float3 n = normalize(float3(-rise, e));
            float u = (0.125 - p.y) / 0.60 - 0.9 * p.x * p.x + 0.50 * w.y + 0.40 * big + 0.45 * p.x * sin(9.0 * t + 0.5) - 0.10 * n.x;
            float3 c = robe(max(u, 0.10 * smoothstep(0.12, 0.05, p.y)));
            float form = 0.52 + 0.62 * saturate(dot(n, normalize(float3(-0.45, 0.55, 0.75))));
            c *= form;
            float torn = 1.5 * w.x + 1.6 * big;
            float lit1 = (0.80 * p.x + 0.62 * p.y - 0.070 - 0.095 * sin(10.0 * t + 0.35)) / 0.12 + torn - 2.4 * smoothstep(0.085, 0.16, p.y);
            float lit2 = (-0.85 * p.x - 0.42 * (p.y + 0.20) - 0.150 - 0.085 * cos(7.0 * t + 0.6)) / 0.12 + torn;
            c = shade(c, 0.95 * smoothstep(-0.70, 1.30, max(lit1, lit2)));
            float turn = 1.0 - saturate(deep / 0.034); turn = 1.0 - sqrt(max(1.0 - turn * turn, 0.0)); // 0 facing us, 1 at the outline
            c = lerp(c, rim, 0.78 * smoothstep(0.50, 1.0, turn));
            c *= 1.0 - 0.85 * smoothstep(0.045, 0.0, hn) * smoothstep(0.12, 0.24, p.y); // the head's shadow on the neck
            col = lerp(col, c * 0.92, cover);
        }
        // light that spills over the edge
        float out1 = max(near, 0.0);
        col += (1.0 - cover) * rim * (0.30 * exp(-out1 * 90.0) + 0.09 * exp(-out1 * 26.0)) * smoothstep(0.14, 0.08, out1);
        // the head: black, with a thin light behind it and one along the jaw
        float low = smoothstep(0.300, 0.215, p.y);
        col = lerp(col, float3(0.004,0.004,0.008), head);
        col += (1.0 - head) * (1.0 - cover) * exp(-max(hn, 0.0) * 60.0) * smoothstep(0.14, 0.08, hn) * float3(0.026,0.044,0.080) * (1.0 - low);
        col += exp(-max(hn, 0.0) * 260.0) * low * cover * (1.0 - head) * rim * (0.95 + 0.30 * sin(12.0 * t + p.x * 30.0));
    } }
    // film grain, strongest on the lit cloth
    float n = hash(fc + floor(iTime * 12.0) * 17.0) - 0.5, lum = dot(col, float3(0.3, 0.5, 0.2));
    col += n * (0.012 + 0.19 * lum);
    o = float4(saturate(col), 1.0);
}
