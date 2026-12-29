import os


def setup_aws_data_path():
    envroot = os.getcwd()
    aws_data_path = set(os.environ.get('AWS_DATA_PATH', '').split(os.pathsep))
    aws_data_path.add(os.path.join(envroot, 'models'))
    os.environ.update({'AWS_DATA_PATH': os.pathsep.join(aws_data_path)})

# Rekognition SDK isn't released to Botcore yet. So, forcing boto to use rekognition models from local path
setup_aws_data_path()
