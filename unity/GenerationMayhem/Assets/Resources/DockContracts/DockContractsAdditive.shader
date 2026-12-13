// Dock Contracts slingshot-ready aura / motes: unlit additive colour (Godot unshaded + blend_add + cull_disabled).
Shader "GenerationMayhem/DockContractsAdditive"
{
    Properties { _Color ("Color", Color) = (1,1,1,1) }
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
            fixed4 _Color;
            struct v2f { float4 pos : SV_POSITION; fixed4 col : COLOR; };
            v2f vert (appdata_full v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.col = v.color * _Color; return o; }
            fixed4 frag (v2f i) : SV_Target { return i.col; }
            ENDCG
        }
    }
}
