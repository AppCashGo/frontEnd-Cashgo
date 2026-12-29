#!/usr/bin/env python3
"""Render current CashGo screen captures with Spanish narration and timed subtitles."""
import argparse
import concurrent.futures
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'tmp/help-video'
CAPTURES = WORK / 'current'
PUBLIC = ROOT / 'public/help'
CONTENT = ROOT / 'src/modules/help/data/help-guides.json'
FFMPEG = shutil.which('ffmpeg')
if not FFMPEG:
    sys.path.insert(0, str(WORK / 'deps'))
    import imageio_ffmpeg
    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
WIDTH, HEIGHT = 1600, 900
BG = '#101e32'
PANEL = '#192c46'
WHITE = '#f3f7fd'
MUTED = '#b7c9df'
BLUE = '#66a8ff'
FONT = Path('/System/Library/Fonts/Supplemental/Arial.ttf')
BOLD = Path('/System/Library/Fonts/Supplemental/Arial Bold.ttf')


def font(size, bold=False):
    return ImageFont.truetype(str(BOLD if bold else FONT), size)


def lines(draw, value, face, width):
    output, current = [], ''
    for word in value.split():
        candidate = f'{current} {word}'.strip()
        if current and draw.textlength(candidate, font=face) > width:
            output.append(current)
            current = word
        else:
            current = candidate
    if current:
        output.append(current)
    return output


def text_block(draw, value, x, y, size, width, color=WHITE, bold=False, spacing=9):
    face = font(size, bold)
    for line in lines(draw, value, face, width):
        draw.text((x, y), line, font=face, fill=color)
        y += size + spacing
    return y


def compose(guide, step, scene, index, destination, after=False, pointer_progress=1):
    canvas = Image.new('RGB', (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0,0,WIDTH,6), fill='#2866c8')
    icon = WORK / 'cashgo-symbol.png'
    if icon.exists():
        brand = Image.open(icon).convert('RGBA').resize((48,48),Image.Resampling.LANCZOS)
        canvas.paste(brand,(36,26),brand)
    draw.text((99,30),'CashGo',font=font(29,True),fill=WHITE)
    draw.text((99,65),'Centro de aprendizaje',font=font(17),fill=MUTED)
    draw.text((WIDTH-38,41),guide['shortTitle'],anchor='ra',font=font(25,True),fill=WHITE)
    draw.text((WIDTH-38,76),'Negocio de demostración',anchor='ra',font=font(17),fill=MUTED)
    source = Image.open(CAPTURES / (scene['after'] if after else scene['file'])).convert('RGB')
    screen_width, screen_height = 1120, 630
    screen = source.resize((screen_width,screen_height),Image.Resampling.LANCZOS)
    draw.rounded_rectangle((30,112,1162,754),radius=13,fill='#334a64')
    canvas.paste(screen,(36,118))
    if not after:
        box = scene['box']
        sx,sy = screen_width/source.width,screen_height/source.height
        rect = (max(36,int(36+box['x']*sx)-3),max(118,int(118+box['y']*sy)-3),
                min(1156,int(36+(box['x']+box['width'])*sx)+3),min(748,int(118+(box['y']+box['height'])*sy)+3))
        if rect[0] < rect[2] and rect[1] < rect[3]:
            draw.rounded_rectangle(rect,radius=7,outline='#236dea',width=4)
            cx,cy = (rect[0]+rect[2])//2,(rect[1]+rect[3])//2
            if scene.get('action'):
                if pointer_progress >= 1:
                    draw.ellipse((cx-14,cy-14,cx+14,cy+14),outline='#147be8',width=4)
                cx = int(cx + (1-pointer_progress)*min(100,1156-cx))
                cy = int(cy + (1-pointer_progress)*min(60,748-cy))
                draw.polygon([(cx,cy),(cx+19,cy+20),(cx+8,cy+20),(cx+2,cy+30)],fill='white',outline='#1263c4')
    draw.rounded_rectangle((1180,112,1566,754),radius=20,fill=PANEL)
    draw.text((1206,142),f'PASO {index+1} DE {len(guide["steps"])}',font=font(19,True),fill=BLUE)
    y = text_block(draw,step['title'],1206,190,36,332,bold=True,spacing=7)
    draw.line((1206,y+23,1540,y+23),fill='#395370',width=2)
    y = text_block(draw,step['body'],1206,y+52,24,330,color=WHITE,spacing=10)
    if y < 651:
        draw.rounded_rectangle((1204,675,1542,724),radius=10,fill='#243c59')
        draw.text((1220,691),'Resultado en pantalla' if after else 'Acción guiada' if scene['action'] else 'Qué debes revisar',
                  font=font(17,True),fill=BLUE)
    draw.text((38,788),guide['title'],font=font(26,True),fill=WHITE)
    draw.text((38,827),'Sigue los pasos en la interfaz de CashGo.',font=font(19),fill=MUTED)
    for i in range(len(guide['steps'])):
        step_width=664/len(guide['steps'])
        start=int(895+i*step_width)
        draw.rounded_rectangle((start,816,int(start+step_width-13),824),radius=4,fill=BLUE if i<=index else '#38516c')
    canvas.save(destination)


def run(args):
    subprocess.run([FFMPEG,'-hide_banner','-loglevel','error','-y',*args],check=True)


def media_duration(path):
    result=subprocess.run([FFMPEG,'-hide_banner','-i',str(path)],capture_output=True,text=True)
    match=re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)',result.stderr)
    if not match:
        raise RuntimeError(f'No se pudo medir {path}')
    h,m,s=map(float,match.groups())
    return h*3600+m*60+s


def timecode(t):
    ms=round(t*1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'


def render(guide, scenes, voice):
    if len(scenes)!=len(guide['steps']):
        raise ValueError(f'{guide["id"]}: faltan capturas verificadas')
    folder=WORK/'rendered'/guide['id']
    folder.mkdir(parents=True,exist_ok=True)
    segments=[]
    captions=['WEBVTT','']
    clock=0
    chapters=[]
    for i,(step,scene) in enumerate(zip(guide['steps'],scenes)):
        audio=folder/f'{i}.aiff'
        narration=f'{step["title"]}. {step["body"]}'
        subprocess.run(['say','-v',voice,'-r','168','-o',str(audio),narration],check=True)
        duration=max(7,media_duration(audio)+1.2)
        first=folder/f'{i}-before.png'
        compose(guide,step,scene,i,first)
        shots=[f"file '{first}'"]
        if scene.get('after'):
            shots=[]
            for movement in range(5):
                frame=folder/f'{i}-cursor-{movement}.png'
                compose(guide,step,scene,i,frame,pointer_progress=movement/4)
                shots += [f"file '{frame}'",'duration 0.16']
            after=folder/f'{i}-after.png'
            compose(guide,step,scene,i,after,after=True)
            lead=min(3.0,duration*0.32)
            shots += [f"file '{first}'",f'duration {lead-.8:.3f}',f"file '{after}'",f'duration {duration-lead:.3f}',f"file '{after}'"]
        else:
            shots += [f'duration {duration:.3f}',f"file '{first}'"]
        listing=folder/f'{i}.txt'
        listing.write_text('\n'.join(shots)+'\n')
        segment=folder/f'{i}.mp4'
        run(['-f','concat','-safe','0','-i',str(listing),'-i',str(audio),
             '-vf','fps=15','-af','adelay=350|350,apad,volume=1.05','-t',f'{duration:.3f}',
             '-c:v','libx264','-preset','ultrafast','-crf','22','-pix_fmt','yuv420p',
             '-c:a','aac','-ar','44100','-b:a','128k','-threads','2',str(segment)])
        segments.append(segment)
        actual=media_duration(segment)
        chapters.append({'start':round(clock,2),'title':step['title']})
        words=narration.split()
        chunks=[' '.join(words[j:j+9]) for j in range(0,len(words),9)]
        length=sum(len(chunk) for chunk in chunks)
        start=clock+.35
        for chunk in chunks:
            end=start+(actual-.6)*len(chunk)/length
            captions += [f'{timecode(start)} --> {timecode(end)}',chunk,'']
            start=end
        clock+=actual
    concat=folder/'segments.txt'
    concat.write_text(''.join(f"file '{segment}'\n" for segment in segments))
    output=PUBLIC/'videos'/f'{guide["id"]}.mp4'
    temporary=folder/'final.mp4'
    run(['-f','concat','-safe','0','-i',str(concat),'-c','copy','-movflags','+faststart',str(temporary)])
    # Decode both streams before replacing the published video.
    subprocess.run([FFMPEG,'-hide_banner','-v','error','-i',str(temporary),'-f','null','-'],check=True)
    duration=media_duration(temporary)
    os.replace(temporary, output)
    Image.open(folder/'0-before.png').save(PUBLIC/'posters'/f'{guide["id"]}.jpg',quality=92)
    (PUBLIC/'captions'/f'{guide["id"]}.vtt').write_text('\n'.join(captions),encoding='utf8')
    print(f'{guide["id"]}: {duration:.1f}s, {len(scenes)} pasos, subtítulos',flush=True)
    return guide['id'], (round(duration),chapters)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--only',nargs='*')
    parser.add_argument('--voice',default='Paulina')
    parser.add_argument('--workers',type=int,default=3)
    options=parser.parse_args()
    guides=json.loads(CONTENT.read_text())
    manifest=json.loads((CAPTURES/'manifest.json').read_text())
    selected=[g for g in guides if not options.only or g['id'] in options.only]
    if not selected: raise SystemExit('No se seleccionaron tutoriales.')
    incomplete=[g['id'] for g in selected if len(manifest.get(g['id'],[]))!=len(g['steps'])]
    if incomplete: raise SystemExit('Faltan capturas de: '+', '.join(incomplete))
    (PUBLIC/'captions').mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=options.workers) as executor:
        results=dict(executor.map(lambda g:render(g,manifest[g['id']],options.voice),selected))
    for guide in guides:
        if guide['id'] in results:
            seconds,chapters=results[guide['id']]
            guide['chapters']=chapters
            guide['duration']=f'{seconds//60}:{seconds%60:02}'
    CONTENT.write_text(json.dumps(guides,ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__':
    main()
