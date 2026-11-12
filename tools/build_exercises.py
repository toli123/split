#!/usr/bin/env python3
"""Build data/exercises.json and img/ex/*.webp from a checkout of
https://github.com/yuhonas/free-exercise-db (public domain / Unlicense).

Usage: python3 -I tools/build_exercises.py /path/to/free-exercise-db [--no-images]
"""
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# type -> (sets, repMin, repMax, restSeconds, unit)
TYPES = {
    "H": (3, 5, 8, 180, "reps"),     # heavy barbell compound
    "C": (3, 8, 12, 120, "reps"),    # compound
    "I": (3, 10, 15, 75, "reps"),    # isolation
    "L": (3, 12, 20, 60, "reps"),    # small muscles / high-rep work
    "B": (3, 6, 12, 120, "reps"),    # bodyweight compound
    "T": (3, 30, 60, 60, "sec"),     # timed hold
}

GEAR_DEFAULT = {
    "barbell": ("barbell", "Barbell"),
    "dumbbell": ("dumbbell", "Dumbbells"),
    "cable": ("cable", "Cable machine"),
    "machine": ("machine", "Machine"),
    "body only": ("bodyweight", "Bodyweight"),
    "e-z curl bar": ("barbell", "EZ-bar"),
    "kettlebells": ("dumbbell", "Kettlebell or dumbbell"),
    "exercise ball": ("other", "Exercise ball"),
    "other": ("other", "Other"),
    None: ("bodyweight", "Bodyweight"),
}

# Lines: id | display name (blank = dataset name) | type | gear (blank = default) | equip override
# Order within a section = popularity order shown in the app.
CURATED = r"""
# chest/upper
Barbell_Incline_Bench_Press_-_Medium_Grip | Incline Barbell Bench Press | H | Incline bench + barbell
Incline_Dumbbell_Press | Incline Dumbbell Press | C | Incline bench + dumbbells
Leverage_Incline_Chest_Press | Incline Chest Press Machine | C | Incline chest press machine
Smith_Machine_Incline_Bench_Press | Smith Machine Incline Press | C | Smith machine + incline bench | machine
Incline_Dumbbell_Flyes | Incline Dumbbell Fly | I | Incline bench + dumbbells
Incline_Cable_Flye | Incline Cable Fly | I | Cable crossover + incline bench
Low_Cable_Crossover | Low-to-High Cable Fly | I | Cable crossover station
Decline_Push-Up | Feet-Elevated Push-Up | B | Bench or box | bodyweight
# chest/mid
Barbell_Bench_Press_-_Medium_Grip | Barbell Bench Press | H | Flat bench + barbell
Dumbbell_Bench_Press | Dumbbell Bench Press | C | Flat bench + dumbbells
Machine_Bench_Press | Chest Press Machine | C | Seated chest press machine
Leverage_Chest_Press | Plate-Loaded Chest Press | C | Plate-loaded chest press machine
Smith_Machine_Bench_Press | Smith Machine Bench Press | C | Smith machine + flat bench | machine
Butterfly | Pec Deck (Machine Fly) | I | Pec deck machine
Cable_Crossover | Cable Crossover | I | Cable crossover station
Dumbbell_Flyes | Dumbbell Fly | I | Flat bench + dumbbells
Flat_Bench_Cable_Flyes | Flat Bench Cable Fly | I | Cable crossover + flat bench
Cable_Chest_Press | Cable Chest Press | C | Cable crossover station
Straight-Arm_Dumbbell_Pullover | Dumbbell Pullover | I | Flat bench + one dumbbell
Pushups | Push-Up | B |
Push-Up_Wide | Wide Push-Up | B |
# chest/lower
Decline_Barbell_Bench_Press | Decline Barbell Bench Press | C | Decline bench + barbell
Decline_Dumbbell_Bench_Press | Decline Dumbbell Bench Press | C | Decline bench + dumbbells
Dips_-_Chest_Version | Chest Dip | B | Dip bars | bodyweight
Leverage_Decline_Chest_Press | Decline Chest Press Machine | C | Decline chest press machine
Decline_Dumbbell_Flyes | Decline Dumbbell Fly | I | Decline bench + dumbbells

# back/lats
Wide-Grip_Lat_Pulldown | Lat Pulldown (wide grip) | C | Lat pulldown machine
Close-Grip_Front_Lat_Pulldown | Close-Grip Lat Pulldown | C | Lat pulldown machine
V-Bar_Pulldown | Neutral-Grip Pulldown (V-bar) | C | Lat pulldown machine + V-bar
Underhand_Cable_Pulldowns | Underhand Lat Pulldown | C | Lat pulldown machine
One_Arm_Lat_Pulldown | Single-Arm Lat Pulldown | C | Lat pulldown or high cable
Pullups | Pull-Up | B | Pull-up bar
Chin-Up | Chin-Up | B | Pull-up bar
Band_Assisted_Pull-Up | Assisted Pull-Up | B | Pull-up bar + band (or assisted machine) | bodyweight
Weighted_Pull_Ups | Weighted Pull-Up | H | Pull-up bar + dip belt | bodyweight
Straight-Arm_Pulldown | Straight-Arm Pulldown | I | High cable + straight bar
Rope_Straight-Arm_Pulldown | Rope Straight-Arm Pulldown | I | High cable + rope
Leverage_Iso_Row | Iso-Lateral Row Machine | C | Plate-loaded row machine
# back/midback
Seated_Cable_Rows | Seated Cable Row | C | Seated cable row station
Bent_Over_Barbell_Row | Barbell Row | H | Barbell
One-Arm_Dumbbell_Row | One-Arm Dumbbell Row | C | Flat bench + dumbbell
T-Bar_Row_with_Handle | T-Bar Row | C | T-bar / landmine
Lying_T-Bar_Row | Chest-Supported T-Bar Row | C | Chest-supported T-bar machine
Leverage_High_Row | High Row Machine | C | Plate-loaded high row machine
Dumbbell_Incline_Row | Chest-Supported Dumbbell Row | C | Incline bench + dumbbells
Bent_Over_Two-Dumbbell_Row | Bent-Over Dumbbell Row | C |
Seated_One-arm_Cable_Pulley_Rows | Single-Arm Cable Row | C | Seated cable row station
Smith_Machine_Bent_Over_Row | Smith Machine Row | C | Smith machine | machine
Reverse_Grip_Bent-Over_Rows | Underhand Barbell Row | C | Barbell
Inverted_Row | Inverted Row | B | Smith machine or low bar | bodyweight
# back/traps
Barbell_Shrug | Barbell Shrug | I | Barbell
Dumbbell_Shrug | Dumbbell Shrug | I |
Leverage_Shrug | Shrug Machine | I | Plate-loaded shrug machine
Cable_Shrugs | Cable Shrug | I | Low cable + bar
Smith_Machine_Behind_the_Back_Shrug | Smith Machine Shrug | I | Smith machine | machine
Upright_Cable_Row | Cable Upright Row | I | Low cable + bar
# back/lowerback
Barbell_Deadlift | Deadlift | H | Barbell | | legs/hamstrings
Rack_Pulls | Rack Pull | H | Power rack + barbell
Hyperextensions_Back_Extensions | Back Extension | L | Back extension (hyperextension) bench | machine | legs/glutes
Seated_Good_Mornings | Seated Good Morning | C | Bench + barbell

# shoulders/front
Dumbbell_Shoulder_Press | Dumbbell Shoulder Press | C | Dumbbells (bench optional)
Standing_Military_Press | Overhead Press (standing) | H | Barbell
Machine_Shoulder_Military_Press | Shoulder Press Machine | C | Shoulder press machine
Seated_Barbell_Military_Press | Seated Barbell Press | H | Upright bench + barbell
Arnold_Dumbbell_Press | Arnold Press | C | Upright bench + dumbbells
Leverage_Shoulder_Press | Plate-Loaded Shoulder Press | C | Plate-loaded shoulder press machine
Smith_Machine_Overhead_Shoulder_Press | Smith Machine Shoulder Press | C | Smith machine + upright bench | machine
Front_Dumbbell_Raise | Dumbbell Front Raise | L |
Front_Cable_Raise | Cable Front Raise | L | Low cable
Front_Plate_Raise | Plate Front Raise | L | Weight plate
# shoulders/side
Side_Lateral_Raise | Dumbbell Lateral Raise | L |
Standing_Low-Pulley_Deltoid_Raise | Cable Lateral Raise | L | Low cable + handle
Seated_Side_Lateral_Raise | Seated Lateral Raise | L | Bench + dumbbells
Cable_Seated_Lateral_Raise | Seated Cable Lateral Raise | L | Low cable + bench
One-Arm_Incline_Lateral_Raise | Incline Lateral Raise | L | Incline bench + dumbbell
Upright_Barbell_Row | Barbell Upright Row | I | Barbell
Standing_Dumbbell_Upright_Row | Dumbbell Upright Row | I |
# shoulders/rear
Reverse_Machine_Flyes | Reverse Pec Deck | L | Pec deck machine (reversed)
Face_Pull | Face Pull | L | High cable + rope
Cable_Rear_Delt_Fly | Cable Rear Delt Fly | L | Cable crossover station
Reverse_Flyes | Bent-Over Dumbbell Reverse Fly | L |
Seated_Bent-Over_Rear_Delt_Raise | Seated Rear Delt Raise | L | Bench + dumbbells
Barbell_Rear_Delt_Row | Rear Delt Barbell Row | I | Barbell
Dumbbell_Lying_Rear_Lateral_Raise | Lying Rear Delt Raise | L | Incline bench + dumbbells

# arms/biceps
Barbell_Curl | Barbell Curl | I | Barbell
EZ-Bar_Curl | EZ-Bar Curl | I | EZ-bar
Dumbbell_Bicep_Curl | Dumbbell Curl | I |
Dumbbell_Alternate_Bicep_Curl | Alternating Dumbbell Curl | I |
Hammer_Curls | Hammer Curl | I |
Incline_Dumbbell_Curl | Incline Dumbbell Curl | I | Incline bench + dumbbells
Preacher_Curl | Preacher Curl | I | Preacher bench + barbell/EZ-bar
Machine_Preacher_Curls | Preacher Curl Machine | I | Preacher curl machine
Machine_Bicep_Curl | Biceps Curl Machine | I | Biceps curl machine
Standing_Biceps_Cable_Curl | Cable Curl | I | Low cable + bar
Cable_Hammer_Curls_-_Rope_Attachment | Rope Hammer Curl | I | Low cable + rope
Concentration_Curls | Concentration Curl | I | Bench + dumbbell
Spider_Curl | Spider Curl | I | Preacher/incline bench + EZ-bar
High_Cable_Curls | High Cable Curl | I | Cable crossover station
Cross_Body_Hammer_Curl | Cross-Body Hammer Curl | I |
Reverse_Barbell_Curl | Reverse Curl | I | Barbell or EZ-bar | | arms/forearms
# arms/triceps
Triceps_Pushdown | Triceps Pushdown (bar) | I | High cable + straight bar
Triceps_Pushdown_-_Rope_Attachment | Rope Pushdown | I | High cable + rope
Triceps_Pushdown_-_V-Bar_Attachment | V-Bar Pushdown | I | High cable + V-bar
Cable_Rope_Overhead_Triceps_Extension | Overhead Rope Extension | I | Cable + rope
EZ-Bar_Skullcrusher | Skullcrusher (EZ-bar) | I | Flat bench + EZ-bar
Close-Grip_Barbell_Bench_Press | Close-Grip Bench Press | C | Flat bench + barbell
Dips_-_Triceps_Version | Triceps Dip | B | Dip bars
Dip_Machine | Dip Machine | C | Seated dip machine
Machine_Triceps_Extension | Triceps Extension Machine | I | Triceps extension machine
Standing_Dumbbell_Triceps_Extension | Overhead Dumbbell Extension | I | One dumbbell
Lying_Dumbbell_Tricep_Extension | Lying Dumbbell Triceps Extension | I | Flat bench + dumbbells
Tricep_Dumbbell_Kickback | Dumbbell Kickback | L |
Cable_One_Arm_Tricep_Extension | Single-Arm Cable Pushdown | I | High cable + handle
Reverse_Grip_Triceps_Pushdown | Reverse-Grip Pushdown | I | High cable + straight bar
Bench_Dips | Bench Dip | B | Bench
Push-Ups_-_Close_Triceps_Position | Close-Grip (Diamond) Push-Up | B |
# arms/forearms
Palms-Up_Barbell_Wrist_Curl_Over_A_Bench | Barbell Wrist Curl | L | Bench + barbell
Palms-Down_Wrist_Curl_Over_A_Bench | Reverse Wrist Curl | L | Bench + barbell
Seated_Dumbbell_Palms-Up_Wrist_Curl | Dumbbell Wrist Curl | L | Bench + dumbbells
Seated_Dumbbell_Palms-Down_Wrist_Curl | Dumbbell Reverse Wrist Curl | L | Bench + dumbbells
Cable_Wrist_Curl | Cable Wrist Curl | L | Low cable + bar
Standing_Palms-Up_Barbell_Behind_The_Back_Wrist_Curl | Behind-the-Back Wrist Curl | L | Barbell
Wrist_Roller | Wrist Roller | L | Wrist roller
Farmers_Walk | Farmer's Walk | T | Heavy dumbbells or handles | dumbbell

# legs/quads
Barbell_Squat | Back Squat | H | Squat rack + barbell
Leg_Press | Leg Press | C | Leg press machine
Hack_Squat | Hack Squat Machine | C | Hack squat machine
Leg_Extensions | Leg Extension | I | Leg extension machine
Front_Barbell_Squat | Front Squat | H | Squat rack + barbell
Smith_Machine_Squat | Smith Machine Squat | C | Smith machine | machine
Split_Squat_with_Dumbbells | Bulgarian Split Squat | C | Bench + dumbbells | | legs/glutes
Dumbbell_Lunges | Dumbbell Lunge | C | | | legs/glutes
Barbell_Walking_Lunge | Walking Lunge (barbell) | C | Barbell | | legs/glutes
Goblet_Squat | Goblet Squat | C | One dumbbell or kettlebell
Dumbbell_Squat | Dumbbell Squat | C |
Dumbbell_Step_Ups | Dumbbell Step-Up | C | Box or bench + dumbbells
Narrow_Stance_Leg_Press | Narrow-Stance Leg Press | C | Leg press machine
Single-Leg_Leg_Extension | Single-Leg Extension | I | Leg extension machine
Trap_Bar_Deadlift | Trap Bar Deadlift | H | Trap (hex) bar | barbell | legs/hamstrings
Bodyweight_Squat | Bodyweight Squat | B |
# legs/hamstrings
Romanian_Deadlift | Romanian Deadlift | C | Barbell | | legs/glutes
Lying_Leg_Curls | Lying Leg Curl | I | Lying leg curl machine
Seated_Leg_Curl | Seated Leg Curl | I | Seated leg curl machine
Stiff-Legged_Dumbbell_Deadlift | Dumbbell Romanian Deadlift | C |
Standing_Leg_Curl | Standing Leg Curl | I | Standing leg curl machine
Stiff-Legged_Barbell_Deadlift | Stiff-Leg Deadlift | C | Barbell
Good_Morning | Good Morning | C | Squat rack + barbell
Sumo_Deadlift | Sumo Deadlift | H | Barbell | | legs/glutes
Glute_Ham_Raise | Glute-Ham Raise | B | GHD bench | machine
Smith_Machine_Stiff-Legged_Deadlift | Smith Machine Romanian Deadlift | C | Smith machine | machine
# legs/glutes
Barbell_Hip_Thrust | Hip Thrust | C | Bench + barbell
Barbell_Glute_Bridge | Barbell Glute Bridge | C | Barbell
One-Legged_Cable_Kickback | Cable Glute Kickback | I | Low cable + ankle strap
Pull_Through | Cable Pull-Through | I | Low cable + rope
Reverse_Hyperextension | Reverse Hyperextension | I | Reverse hyper machine
Single_Leg_Glute_Bridge | Single-Leg Glute Bridge | L |
Glute_Kickback | Glute Kickback | L |
# legs/calves
Standing_Calf_Raises | Standing Calf Raise | L | Standing calf raise machine
Seated_Calf_Raise | Seated Calf Raise | L | Seated calf raise machine
Calf_Press_On_The_Leg_Press_Machine | Leg Press Calf Raise | L | Leg press machine
Smith_Machine_Calf_Raise | Smith Machine Calf Raise | L | Smith machine + step | machine
Standing_Dumbbell_Calf_Raise | Dumbbell Calf Raise | L | Dumbbells + step
Standing_Barbell_Calf_Raise | Barbell Calf Raise | L | Barbell
Donkey_Calf_Raises | Donkey Calf Raise | L | Donkey calf machine or step | machine
Calf_Press | Calf Press Machine | L | Calf press machine
# legs/thighs
Thigh_Adductor | Hip Adduction Machine (inner thigh) | I | Adductor machine
Thigh_Abductor | Hip Abduction Machine (outer thigh) | I | Abductor machine
Cable_Hip_Adduction | Cable Hip Adduction | I | Low cable + ankle strap
Plie_Dumbbell_Squat | Sumo (Plie) Dumbbell Squat | C | One dumbbell

# core/abs
Cable_Crunch | Cable Crunch | L | High cable + rope
Ab_Crunch_Machine | Ab Crunch Machine | L | Ab crunch machine
Hanging_Leg_Raise | Hanging Leg Raise | L | Pull-up bar
Knee_Hip_Raise_On_Parallel_Bars | Captain's Chair Knee Raise | L | Captain's chair / dip station | bodyweight
Crunches | Crunch | L |
Reverse_Crunch | Reverse Crunch | L |
Decline_Crunch | Decline Crunch | L | Decline bench
Plank | Plank | T |
Ab_Roller | Ab Wheel Rollout | L | Ab wheel
Flat_Bench_Lying_Leg_Raise | Lying Leg Raise | L | Flat bench
Sit-Up | Sit-Up | L |
Air_Bike | Bicycle Crunch | L |
Dead_Bug | Dead Bug | L |
Exercise_Ball_Crunch | Exercise Ball Crunch | L | Exercise ball
# core/obliques
Standing_Cable_Wood_Chop | Cable Woodchop | L | Cable + handle
Russian_Twist | Russian Twist | L |
Oblique_Crunches | Oblique Crunch | L |
Side_Bridge | Side Plank | T |
Dumbbell_Side_Bend | Dumbbell Side Bend | L | One dumbbell
Pallof_Press | Pallof Press | L | Cable + handle
Decline_Oblique_Crunch | Decline Oblique Crunch | L | Decline bench
Cross-Body_Crunch | Cross-Body Crunch | L |
"""

MUSCLE_NAMES = {
    "abdominals": "Abs", "hamstrings": "Hamstrings", "adductors": "Inner thigh",
    "quadriceps": "Quads", "biceps": "Biceps", "shoulders": "Shoulders",
    "chest": "Chest", "middle back": "Mid back", "calves": "Calves",
    "glutes": "Glutes", "lower back": "Lower back", "lats": "Lats",
    "triceps": "Triceps", "traps": "Traps", "forearms": "Forearms",
    "neck": "Neck", "abductors": "Outer thigh",
}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    do_images = "--no-images" not in sys.argv
    db = {x["id"]: x for x in json.load(open(os.path.join(src, "dist", "exercises.json")))}

    out, seen, missing = [], {}, []
    section = None
    for raw in CURATED.strip().splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            section = line[1:].strip()
            continue
        parts = [p.strip() for p in line.split("|")]
        parts += [""] * (6 - len(parts))
        xid, name, typ, gear, equip, extra = parts[:6]
        if xid not in db:
            missing.append(xid)
            continue
        if xid in seen:
            seen[xid]["tags"].append(section)
            continue
        src_ex = db[xid]
        d_equip, d_gear = GEAR_DEFAULT[src_ex["equipment"]]
        sets, rmin, rmax, rest, unit = TYPES[typ]
        tags = [section] + [t.strip() for t in extra.split(",") if t.strip()]
        ex = {
            "id": xid,
            "name": name or src_ex["name"],
            "tags": tags,
            "equip": equip or d_equip,
            "gear": gear or d_gear,
            "type": typ,
            "sets": sets, "repMin": rmin, "repMax": rmax, "rest": rest, "unit": unit,
            "mechanic": src_ex.get("mechanic") or "compound",
            "level": src_ex.get("level") or "beginner",
            "primary": [MUSCLE_NAMES[m] for m in src_ex["primaryMuscles"]],
            "secondary": [MUSCLE_NAMES[m] for m in src_ex["secondaryMuscles"]],
            "steps": src_ex["instructions"],
        }
        seen[xid] = ex
        out.append(ex)

    if missing:
        sys.exit("Missing ids in dataset: " + ", ".join(missing))

    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    with open(os.path.join(ROOT, "data", "exercises.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(f"{len(out)} exercises written")

    if not do_images:
        return
    img_dir = os.path.join(ROOT, "img", "ex")
    os.makedirs(img_dir, exist_ok=True)
    total = 0
    for ex in out:
        for i in (0, 1):
            p = os.path.join(src, "exercises", ex["id"], f"{i}.jpg")
            im = Image.open(p).convert("RGB")
            w, h = im.size
            big = im.resize((480, round(h * 480 / w)), Image.LANCZOS)
            dst = os.path.join(img_dir, f"{ex['id']}-{i}.webp")
            big.save(dst, "WEBP", quality=62, method=6)
            total += os.path.getsize(dst)
            if i == 0:
                # square-ish thumbnail, centre crop
                side = min(w, h)
                left, top = (w - side) // 2, (h - side) // 2
                th = im.crop((left, top, left + side, top + side)).resize((144, 144), Image.LANCZOS)
                dst = os.path.join(img_dir, f"{ex['id']}-t.webp")
                th.save(dst, "WEBP", quality=60, method=6)
                total += os.path.getsize(dst)
    print(f"images written, {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
