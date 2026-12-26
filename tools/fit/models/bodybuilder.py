# Flexing on one knee. Positions are in scan.npz units, as every number here unless said otherwise.
NAME, G = 'Bodybuilder', 1.72                       # G: metres per scan unit
CUT = lambda x, y, z: (x > .03) & (x < .165) & (y < .205) & (z > .21)   # parts to leave out
EARS = [((.045,.905,.14),(.035,.98,.215)), ((-.092,.875,.185),(-.107,.925,.258))]; EAR_R = .040  # base and tip of the ears, left out too
JOINTS = dict(pelvis=(.03,.30,.11),spine=(.04,.37,.13),chest=(.04,.51,.11),neck=(0,.72,.07),upperArmL=(.22,.665,-.01),forearmL=(.43,.54,.03),handL=(.27,.42,.19),upperArmR=(-.2,.64,.07),forearmR=(-.41,.59,.16),handR=(-.35,.82,.31),thighL=(.12,.24,.1),shinL=(.44,.12,.2),thighR=(-.06,.25,.12))
FACE = dict(eyeL=(.045,.835,.223), eyeR=(-.03,.822,.24), nose=(.03,.780,.328))
HIPS, HUP = (.18,-.01,-.02), (0,1,.05)              # from right to left across the hips, and up the pelvis
CHEST, CUP = (.42,.025,-.08), (-.04,.21,-.03)       # the same for the shoulders
LEGS = dict(L=((.32,-.12,.1),(-.19,-.14,-.10)), R=((-.08,-.33,.05),(.02,-.05,-.3)))  # directions of thigh and shin
SHIN = (.60, .16)                                   # original's height in metres where trust in the shin starts, and over how far it grows
SOFT = [.4,.25,.15,.12]                             # last stiffness steps of the wrap; higher ignores small tufts
SIDE = dict(arm=.85, leg=.94, torso=.15)            # how far to believe the left side over the right
CREASE = (.115, .09, .11)                           # metres around the inside of the elbow not to trust: radius, more in front, fade
SIZE = dict(hand=1.16, foot=1.28, shin=(1.05,1.42), metatarsus=(1.08,1.38), thigh=1.12, tail=(1.15,1.2), ears=.25)  # sizes of what the original fills in: (length, girth)
HEADER = dict(hand=1.16, tail=1.8, middle={'tusks':-.35}, low={})
