# Striding, arms low, claws open. The lower shins, feet and tip of the tail are cut off at the floor. See bodybuilder.py for what each setting means.
NAME, G = 'Strut', 1.9
CUT = lambda x, y, z: ((x > -.03) & (x < .065) & (y < .345) & (z > .10)) | ((x > -.11) & (x < .11) & (y > .30) & (y < .465) & (z > .13))  # the second box is the sculpted tuft of fur
EARS = [((.0,.915,.075),(.0,.982,-.005)), ((-.105,.91,.095),(-.165,.975,.04))]; EAR_R = .030
JOINTS = dict(pelvis=(0,.40,.03),spine=(0,.47,.05),chest=(.01,.58,.04),neck=(-.02,.79,.0),upperArmL=(.2,.745,.02),forearmL=(.315,.60,.02),handL=(.32,.46,.17),upperArmR=(-.225,.71,-.04),forearmR=(-.28,.53,-.07),handR=(-.32,.36,-.01),thighL=(.09,.36,.02),shinL=(.23,.08,.04),thighR=(-.10,.36,.04),shinR=(-.20,.09,.14))
FACE = dict(eyeL=(-.016,.898,.156), eyeR=(-.073,.890,.160), nose=(-.027,.862,.243))
HIPS, HUP = (.2,.0,-.02), (0,1,.08)
CHEST, CUP = (.43,.035,.06), (-.03,.21,-.04)
LEGS = dict(L=((.14,-.28,.02),(.02,-.09,-.19)), R=((-.10,-.27,.10),(-.01,-.09,-.17)))
SHIN = (.50, .16)
SOFT = [.6,.45,.35,.3]
SIDE = dict(arm=.12, leg=.7, torso=.35)
CREASE = (.03, .03, .06)
SIZE = dict(hand=1.12, foot=1.2, shin=(1.05,None), metatarsus=(1.06,1.25), thigh=1.12, tail=(1.1,1.1), ears=.25)
HEADER = dict(hand=1.12, tail=1.9, middle={'tusks':-.35}, low={})
