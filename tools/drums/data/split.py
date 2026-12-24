# the drum stem into its pieces, with the app's own splitter
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + '/../../../engine')
import stagehand_drums as sd
from drumsep.net import CHUNK, NAMES
def load(): return sd.load_splitter('weights/drumsep.ckpt')
