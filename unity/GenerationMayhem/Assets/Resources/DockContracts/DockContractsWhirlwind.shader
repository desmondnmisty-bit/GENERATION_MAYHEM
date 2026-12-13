// Oct 30 Dock Contracts whirlwind cone (Vixen's SONIC SCREAM). Same GLSL as Godot shaders/dock_contracts_whirlwind.gdshader.
// Local space: apex at origin, axis +Z, 13 m long. Unlit, additive, double sided; works in Built-in and URP (SRPDefaultUnlit).
Shader "GenerationMayhem/DockContractsWhirlwind"
{
    Properties { _UT ("u_t", Float) = 0 _UA ("u_a", Float) = 0 }
    SubShader
    {
        Tags { "Queue" = "Transparent" "RenderType" = "Transparent" "IgnoreProjector" = "True" }
        Blend SrcAlpha One
        ZWrite Off
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            float _UT; float _UA;
            struct v2f { float4 pos : SV_POSITION; float3 p : TEXCOORD0; };
            v2f vert (appdata_base v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.p = v.vertex.xyz; return o; }
            fixed4 frag (v2f i) : SV_Target
            {
                float a = atan2(i.p.y, i.p.x);
                float z = i.p.z;
                float s = sin(a * 6.0 + z * 1.7 - _UT * 26.0) * 0.5 + 0.5;
                float s2 = sin(a * 11.0 - z * 2.3 - _UT * 17.0) * 0.5 + 0.5;
                float st = smoothstep(0.55, 1.0, s) * 0.8 + smoothstep(0.7, 1.0, s2) * 0.6;
                float fade = smoothstep(0.0, 1.5, z) * (1.0 - smoothstep(9.0, 13.0, z));
                float3 c = lerp(float3(1.0, 0.12, 0.8), float3(0.75, 0.95, 1.0), s2);
                return fixed4(c * st * fade * _UA, saturate(st * fade * _UA));
            }
            ENDCG
        }
    }
}
