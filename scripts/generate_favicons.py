import os
import base64
from PIL import Image

def generate():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src_ico = os.path.join(root, 'app_icon.ico')
    
    if not os.path.exists(src_ico):
        raise FileNotFoundError(f"Source icon not found at {src_ico}")
        
    im = Image.open(src_ico).convert('RGBA')
    
    targets = [
        os.path.join(root, 'desktop', 'public'),
        os.path.join(root, 'department-reporter', 'public')
    ]
    
    for d in targets:
        os.makedirs(d, exist_ok=True)
        
        # 1. Base 256x256 PNG
        png_256 = os.path.join(d, 'favicon-256x256.png')
        im.save(png_256, format='PNG')
        
        # 2. Resized PNGs
        im.resize((16, 16), Image.Resampling.LANCZOS).save(os.path.join(d, 'favicon-16x16.png'), format='PNG')
        im.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(d, 'favicon-32x32.png'), format='PNG')
        im.resize((48, 48), Image.Resampling.LANCZOS).save(os.path.join(d, 'favicon-48x48.png'), format='PNG')
        im.resize((180, 180), Image.Resampling.LANCZOS).save(os.path.join(d, 'apple-touch-icon.png'), format='PNG')
        im.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(d, 'favicon-192x192.png'), format='PNG')
        im.resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(d, 'favicon-512x512.png'), format='PNG')
        im.save(os.path.join(d, 'favicon.png'), format='PNG')
        
        # 3. Multi-resolution ICO
        im.save(
            os.path.join(d, 'favicon.ico'),
            format='ICO',
            sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
        )
        
        # 4. SVG with embedded high-res PNG image
        with open(png_256, 'rb') as f:
            b64_data = base64.b64encode(f.read()).decode('utf-8')
            
        svg_content = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="100%" height="100%">
  <image href="data:image/png;base64,{b64_data}" width="256" height="256"/>
</svg>
'''
        with open(os.path.join(d, 'favicon.svg'), 'w', encoding='utf-8') as f:
            f.write(svg_content)
            
        print(f"Generated icons in {d}")

if __name__ == '__main__':
    generate()
